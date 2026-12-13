/**
 * An MCP door, past its admission, answers each JSON-RPC message as mcpHandler documents (packages/grizzle
 * mcp/handler.ts), over a real installation of the login generate served through it.
 *
 * Property, over drawn members and notes stored, the person a token names, what its headers state, and one message: a
 * person the admission read finds no member is refused (403) whatever the message; a revision the door does not speak
 * is refused (400, -32022, naming those it does); a modern request (2026-07-28) whose headers do not state its body
 * (its `_meta`'s revision, Mcp-Method, Mcp-Name, plain or in its Base64 sentinel) is refused (400, -32020); every
 * other is answered in its era, a modern result complete and naming the server, a cacheable one private and of no
 * freshness, a method of the legacy era alone (initialize, ping) or none 404 in the modern one, and server/discover
 * naming the revisions the door speaks; a legacy `initialize` answers the revision asked
 * where the door speaks it, else its newest legacy one, the server's name, title, instructions and version (the catalogue's
 * digest); `ping` an empty result; `tools/list` the catalogue's tools as generate wrote them, the read `notes` stating
 * its view as MCP Apps reads it (`_meta.ui.resourceUri`, the app's `ui://` URI, and `visibility`); `tools/call` of a read its
 * rows over the stored notes in key order, its argument the program's parameter, as structured content and as its JSON
 * text; of the write addNotes, which its person confirms through a form of one yes or no: refused (-32021, 400 in the
 * modern era, naming the elicitation capability) where its client cannot be asked to fill a form (a legacy request, or
 * a modern one whose `_meta` declares no elicitation or its URL mode alone), its first call an input-required result
 * whose one input request is that form, its message stating the call's arguments as their JSON text, and its repeat
 * answering it: a decline, a cancel or an accept whose content the form does not take an error result `unconfirmed`,
 * with a read after it answering the stored notes alone (nothing written), and an accept of content the form takes
 * its outcome, accepted, unchanged, or a refusal of a note whose id holds another body as an error result the agent
 * reads, without the server's message; an input fault an error result of kind input; an unknown tool,
 * an unknown method and an unknown resource their JSON-RPC errors; `resources/list`, `resources/read` and the
 * `read_resource` tool the declared resources, the app listed and read as `text/html;profile=mcp-app` with its HTML and
 * its `_meta.ui`, its media setting bound by the config, the spec's `UIResourceMeta` JSON (answers.fixtures.ts
 * deskViewMeta); a notification 202 with no body.
 * Oracle: specification, the door's answers as mcpHandler states them, over a model of the stored notes and the write's
 * add-wins outcome.
 *
 * Features: each message's answer, and a person not admitted.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { steeredAtList } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Option } from "effect"
import type { Json } from "#compiler/core/canonical.ts"
import { isRecord } from "#compiler/core/record.ts"
import { jsonText, trusted, trustedJson } from "#compiler/core/trusted.ts"
import { readMcpCatalogue, sha256Hex, wellFormed } from "#compiler/plan/runtime.ts"
import { mcpHandler } from "#mcp/index.ts"
import {
	addNotesConfirm,
	aims,
	answeringOf,
	caseGen,
	type DoorCase,
	deskAt,
	deskSettings,
	deskTemplate,
	deskView,
	deskViewMeta,
	type Elicits,
	type Feature,
	featuresOf,
	isNotification,
	type Message,
	modern,
	notesAt,
	resource,
	skill,
	supported,
	tokenFor,
	unspoken,
	writeAnswerOf
} from "#test/pg/mcp/answers.fixtures.ts"
import { testSla } from "#test/support/deadline.ts"
import { loadMigrated } from "#test/support/install-migrate.ts"
import { servedGenerated } from "#test/support/served-db.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"
import { withLayer } from "#test/support/with-layer.ts"

/** A message's JSON-RPC method, the tool its `tools/call` names, or its target's URI, as its request states them. */
interface Called {
	readonly method: string
	readonly params: { readonly [key: string]: Json }
	readonly name: string | undefined
}

/** The URIs the door lists its two resources by, as its catalogue states them. */
interface Uris {
	readonly skill: string
	readonly view: string
}

/** The method, params and target a message calls with. */
const calledOf = (message: Message, uris: Uris): Called => {
	const call = (name: string, args: Json): Called => ({
		method: "tools/call",
		params: { name, arguments: args },
		name
	})
	const request = (method: string, params: { readonly [key: string]: Json }): Called => ({
		method,
		params,
		name: undefined
	})
	switch (message.kind) {
		case "initialize":
			return request("initialize", {
				protocolVersion: message.revision,
				capabilities: {},
				clientInfo: { name: "answers.test", version: "1" }
			})
		case "ping":
		case "server/discover":
		case "tools/list":
		case "resources/list":
			return request(message.kind, {})
		case "notes":
			return call("notes", {})
		case "notesFrom":
			return call("notesFrom", { from: message.from })
		case "addNotes": {
			const called = call("addNotes", writeArguments(message))
			const step = message.confirm
			return step.kind === "ask"
				? called
				: {
						...called,
						params: {
							...called.params,
							inputResponses: {
								confirm:
									step.action === "accept"
										? {
												action: "accept",
												content: { sure: step.content === "valid" ? true : "yes" }
											}
										: { action: step.action }
							}
						}
					}
		}
		case "input fault":
			return call("notesFrom", { from: "one" })
		case "unknown tool":
			return call("noTool", {})
		case "resources/read": {
			const uri =
				message.target === "skill"
					? uris.skill
					: message.target === "view"
						? uris.view
						: `${uris.skill}.unknown`
			return { method: "resources/read", params: { uri }, name: uri }
		}
		case "read_resource":
			return call("read_resource", { name: skill.name })
		case "notification":
			return request("notifications/initialized", {})
		case "unknown method":
			return request("tools/unknown", {})
	}
}

/** The arguments of a call of the write addNotes: its notes inserted. */
const writeArguments = (message: Extract<Message, { readonly kind: "addNotes" }>): Json => ({
	params: {},
	facts: { insert: { Note: message.notes } }
})

/** The client capabilities a modern request's `_meta` declares, by the elicitation it declares (Elicits). */
const capabilitiesOf = (elicits: Elicits): Json => {
	switch (elicits) {
		case "form":
			return { elicitation: { form: {} } }
		case "bare":
			return { elicitation: {} }
		case "url":
			return { elicitation: { url: {} } }
		case "none":
			return {}
	}
}

/** A header's value in its Base64 sentinel (streamable-http.md Value Encoding). */
const sentinel = (value: string): string =>
	`=?base64?${new TextEncoder().encode(value).toBase64()}?=`

/** The POST of a case's message, its headers what the case states, its body a request of id 1 or a notification. */
const requestOf = (c: DoorCase, uris: Uris): Request => {
	const called = calledOf(c.message, uris)
	const headers = new Headers({
		authorization: `Bearer ${tokenFor(c.person)}`,
		"content-type": "application/json"
	})
	const stated = c.stated
	const meta: { readonly [key: string]: Json } =
		stated.kind === "modern"
			? {
					_meta: {
						"io.modelcontextprotocol/protocolVersion":
							stated.headers === "meta" ? "2025-11-25" : modern,
						"io.modelcontextprotocol/clientInfo": { name: "answers.test", version: "1" },
						"io.modelcontextprotocol/clientCapabilities": capabilitiesOf(stated.elicits)
					}
				}
			: {}
	switch (stated.kind) {
		case "legacy":
			if (stated.header !== "none") {
				headers.set("mcp-protocol-version", stated.header)
			}
			break
		case "unsupported":
			headers.set("mcp-protocol-version", unspoken)
			break
		case "modern": {
			headers.set("mcp-protocol-version", modern)
			headers.set("mcp-method", stated.headers === "method" ? "tools/list-other" : called.method)
			const name = stated.headers === "name" ? "another" : called.name
			if (name !== undefined) {
				headers.set("mcp-name", stated.encoded ? sentinel(name) : name)
			}
			break
		}
	}
	const params = { ...called.params, ...meta }
	const body: Json = isNotification(c.message)
		? { jsonrpc: "2.0", method: called.method }
		: { jsonrpc: "2.0", id: 1, method: called.method, params }
	return new Request(resource, { method: "POST", headers, body: jsonText(body) })
}

/** A modern call of the read notes by `person`'s token: what the stored notes are past another call. */
const notesRequest = (person: number): Request =>
	new Request(resource, {
		method: "POST",
		headers: {
			authorization: `Bearer ${tokenFor(person)}`,
			"content-type": "application/json",
			"mcp-protocol-version": modern,
			"mcp-method": "tools/call",
			"mcp-name": "notes"
		},
		body: jsonText({
			jsonrpc: "2.0",
			id: 2,
			method: "tools/call",
			params: {
				name: "notes",
				arguments: {},
				_meta: {
					"io.modelcontextprotocol/protocolVersion": modern,
					"io.modelcontextprotocol/clientInfo": { name: "answers.test", version: "1" },
					"io.modelcontextprotocol/clientCapabilities": {}
				}
			}
		})
	})

/** A JSON value's member at `key`, undefined where it is no record. */
const at = (value: unknown, key: string): unknown => (isRecord(value) ? value[key] : undefined)

/** An error result's JSON text, read back: what the agent reads of a refusal. */
const errorText = (result: unknown): unknown => {
	const content = at(result, "content")
	const first: unknown = Arr.isArray(content) ? content[0] : undefined
	const text = at(first, "text")
	return typeof text === "string" ? trustedJson<unknown>(text) : undefined
}

const situations = [
	"initialize at a revision the door speaks",
	"initialize at another",
	"ping",
	"server/discover",
	"a legacy method under the modern revision",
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
	"resources/read of an app",
	"resources/read of an unknown resource",
	"read_resource",
	"a notification",
	"an unknown method",
	"a person not admitted",
	"a legacy request",
	"a modern request",
	"a modern request's name in its Base64 sentinel",
	"a revision the door does not speak",
	"a _meta that states another revision than its header",
	"an Mcp-Method that states another method",
	"an Mcp-Name that states another target",
	"a legacy write",
	"a write whose client declares URL elicitation alone",
	"a write whose client declares no elicitation",
	"a write asking its person",
	"a write its person declines",
	"a write its person cancels",
	"a write accepted with content its form does not take",
	"a client declaring elicitation of no mode"
] as const satisfies ReadonlyArray<Feature>

/**
 * Each message an admitted person posts is answered in the era its headers state as the door's rules state, a revision
 * it does not speak and a modern header that does not state the body refused, and a person not admitted is refused.
 */
export const anMcpDoorAnswersEachMessagePastItsAdmissionAsItsRulesState = property.explore(
	steeredAtList(caseGen, aims),
	{
		needs: { desk: Substrate.fresh(deskTemplate) },
		situations: [...situations] satisfies ReadonlyArray<Reached<Feature>>,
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
								const [listedSkill, listedView] = listed.items
								if (listedView === undefined) {
									return assert.fail("the door lists its app")
								}
								const viewUri = `ui://${d.login.name}/${deskView.name}`
								const version = sha256Hex(wellFormed(jsonText(trusted<Json>(json))))
								yield* Effect.gen(function* () {
									const handler = yield* mcpHandler({
										login: served.login,
										catalogue: json,
										sla: testSla,
										settings: deskSettings
									})
									const response = yield* Effect.promise(() =>
										handler(requestOf(c, { skill: listedSkill.uri, view: listedView.uri }))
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
									for (const feature of featuresOf(c)) {
										notes.note(feature)
									}
									const answering = answeringOf(c)
									if (isNotification(c.message) && answering !== "unsupported") {
										assert.deepEqual(
											[response.status, yield* Effect.promise(() => response.text())],
											[202, ""],
											`a notification is accepted with no body\n${printed}`
										)
										return
									}
									const answer: unknown = yield* Effect.promise(() => response.json())
									const code = at(at(answer, "error"), "code")
									switch (answering) {
										case "unsupported":
											assert.deepEqual(
												[response.status, code, at(at(answer, "error"), "data")],
												[400, -32022, { supported: [...supported], requested: unspoken }],
												`a revision the door does not speak is refused, naming those it does\n${printed}`
											)
											return
										case "mismatched":
											assert.deepEqual(
												[response.status, code],
												[400, -32020],
												`a modern header that does not state the body is refused\n${printed}`
											)
											return
										case "legacy":
										case "modern":
											break
									}
									const era = answering
									assert.deepEqual(
										[at(answer, "jsonrpc"), at(answer, "id")],
										["2.0", 1],
										`the answer is the request's\n${printed}`
									)
									const result = at(answer, "result")
									/** A result as the era states it: a modern one complete, naming the server, a cacheable one private and of no freshness. */
									const finished = (
										cache: "cacheable" | "uncached",
										legacy: { readonly [key: string]: Json }
									): Json =>
										era === "legacy"
											? legacy
											: {
													...legacy,
													resultType: "complete",
													...(cache === "cacheable" ? { ttlMs: 0, cacheScope: "private" } : {}),
													_meta: {
														"io.modelcontextprotocol/serverInfo": {
															name: d.login.name,
															title: "Desk agent",
															version
														}
													}
												}
									const answered = (
										cache: "cacheable" | "uncached",
										legacy: { readonly [key: string]: Json }
									) =>
										assert.deepEqual(
											[response.status, result],
											[200, finished(cache, legacy)],
											`${era}: the answer\n${printed}`
										)
									const structured = (value: Json) =>
										answered("uncached", {
											content: [{ type: "text", text: jsonText(value) }],
											structuredContent: value
										})
									const noMethod = () =>
										assert.deepEqual(
											[response.status, code],
											[era === "modern" ? 404 : 200, -32601],
											`${era}: a method it does not answer\n${printed}`
										)
									const capabilities = {
										tools: { listChanged: false },
										resources: { listChanged: false }
									}
									const rows = (from: number): Json => ({
										rows: Arr.map(notesAt(c.notes, from), (n) => ({ id: n.id, body: n.body }))
									})
									const m = c.message
									switch (m.kind) {
										case "initialize": {
											if (era === "modern") {
												return noMethod()
											}
											const spoken = m.revision !== unspoken
											answered("uncached", {
												protocolVersion: spoken ? m.revision : "2025-11-25",
												capabilities,
												serverInfo: { name: d.login.name, title: "Desk agent", version },
												instructions: "Do only what your person asked."
											})
											return
										}
										case "ping":
											return era === "modern" ? noMethod() : answered("uncached", {})
										case "server/discover":
											return era === "legacy"
												? noMethod()
												: answered("cacheable", {
														supportedVersions: [...supported],
														capabilities,
														instructions: "Do only what your person asked."
													})
										case "tools/list": {
											const tools = at(result, "tools")
											const notesTool = Arr.isArray(tools)
												? Option.getOrUndefined(
														Arr.findFirst(tools, (t: unknown) => at(t, "name") === "notes")
													)
												: undefined
											assert.deepEqual(
												at(notesTool, "_meta"),
												{ ui: { resourceUri: viewUri, visibility: ["model", "app"] } },
												`${era}: the read notes states its view, MCP Apps' _meta.ui\n${printed}`
											)
											return answered("cacheable", {
												tools: trusted<Json>(catalogue.value.tools)
											})
										}
										case "notes":
											return structured(rows(Number.NEGATIVE_INFINITY))
										case "notesFrom":
											return structured(rows(m.from))
										case "addNotes": {
											const written = writeAnswerOf(c, m)
											/** The notes a read answers past this call: the stored ones, nothing written. */
											const unwritten = Effect.gen(function* () {
												const read = yield* Effect.promise(() => handler(notesRequest(c.person)))
												const after: unknown = yield* Effect.promise(() => read.json())
												assert.deepEqual(
													at(at(at(after, "result"), "structuredContent"), "rows"),
													at(rows(Number.NEGATIVE_INFINITY), "rows"),
													`a write not confirmed writes nothing\n${printed}`
												)
											})
											switch (written.kind) {
												case "unaskable":
													assert.deepEqual(
														[response.status, code, at(at(answer, "error"), "data")],
														[
															era === "modern" ? 400 : 200,
															-32021,
															{ requiredCapabilities: { elicitation: { form: {} } } }
														],
														`${era}: a confirmed write its client cannot be asked for is refused, naming the capability\n${printed}`
													)
													return yield* unwritten
												case "asking":
													assert.deepEqual(
														[response.status, result],
														[
															200,
															{
																resultType: "input_required",
																inputRequests: {
																	confirm: {
																		method: "elicitation/create",
																		params: {
																			mode: "form",
																			message: `${addNotesConfirm.message}\n\nAdd notes: ${jsonText(writeArguments(m))}`,
																			requestedSchema: {
																				type: "object",
																				properties: {
																					sure: {
																						type: "boolean",
																						title: "Sure",
																						description: "Whether the notes are right."
																					}
																				},
																				required: ["sure"]
																			}
																		}
																	}
																},
																_meta: {
																	"io.modelcontextprotocol/serverInfo": {
																		name: d.login.name,
																		title: "Desk agent",
																		version
																	}
																}
															}
														],
														`a confirmed write asks its person, its form stating the call's arguments exactly\n${printed}`
													)
													return yield* unwritten
												case "unconfirmed":
													assert.deepEqual(
														[at(result, "isError"), errorText(result)],
														[
															true,
															{
																_tag: "unconfirmed",
																retry: written.why === "cancel" ? "safe" : "never",
																why: written.why
															}
														],
														`a write its person does not confirm is an error result\n${printed}`
													)
													return yield* unwritten
												case "committed":
													break
											}
											const verdict = written.verdict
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
											assert.deepEqual(
												[response.status, code],
												[200, -32602],
												`an unknown tool is invalid params\n${printed}`
											)
											return
										case "unknown method":
											return noMethod()
										case "resources/list":
											return answered("cacheable", {
												resources: [
													{
														uri: listedSkill.uri,
														name: skill.name,
														title: skill.title,
														description: skill.description,
														mimeType: skill.mimeType
													},
													{
														uri: viewUri,
														name: deskView.name,
														title: deskView.title,
														description: deskView.description,
														mimeType: "text/html;profile=mcp-app",
														_meta: deskViewMeta
													}
												]
											})
										case "resources/read":
											switch (m.target) {
												case "skill":
													return answered("cacheable", {
														contents: [
															{ uri: listedSkill.uri, mimeType: skill.mimeType, text: skill.text }
														]
													})
												case "view":
													return answered("cacheable", {
														contents: [
															{
																uri: viewUri,
																mimeType: "text/html;profile=mcp-app",
																text: deskView.html,
																_meta: deskViewMeta
															}
														]
													})
												case "unknown":
													break
											}
											assert.deepEqual(
												[response.status, code],
												[200, era === "modern" ? -32602 : -32002],
												`${era}: an unknown resource\n${printed}`
											)
											return
										case "read_resource":
											return structured({
												name: skill.name,
												mimeType: skill.mimeType,
												text: skill.text
											})
										case "notification":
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
		budget: { floor: 27, steered: 108 },
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/mcp/handler.ts",
				original: "\t\t\treturn { _meta: { ui: served.ui } }",
				replacement: "\t\t\treturn {}",
				why: "An app is listed and read without its _meta.ui, so its host applies no CSP it declared and denies its connections."
			},
			{
				file: "packages/grizzle/src/mcp/handler.ts",
				original: "\ttext: served.resource.text,\n\t...metaOf(served)",
				replacement: "\ttext: served.resource.text",
				why: "An app's read, the one a host builds its view's CSP from, states none of its _meta."
			},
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
				original: "\t\t\t\t\t\tOption.getOrElse(() => legacyRevisions[0])",
				replacement: "\t\t\t\t\t\tOption.getOrElse(() => legacyRevisions[1])",
				why: "initialize answers a revision the door does not speak with its oldest, not its newest."
			},
			{
				file: "packages/grizzle/src/mcp/handler.ts",
				original:
					'\t\t\t(meta) => meta["io.modelcontextprotocol/protocolVersion"] === modernRevision',
				replacement: "\t\t\t() => true",
				why: "A modern request whose _meta states another revision than its header is answered."
			},
			{
				file: "packages/grizzle/src/mcp/handler.ts",
				original: '\t\t\t: code === -32601 && era === "modern"\n\t\t\t\t? 404',
				replacement: "\t\t\t: false\n\t\t\t\t? 404",
				why: "A modern request of a method the door does not answer is answered 200, which a client reads as a legacy server's."
			},
			{
				file: "packages/grizzle/src/mcp/handler.ts",
				original: '\t\tcase "legacy":\n\t\t\treturn "nothing"',
				replacement: '\t\tcase "legacy":\n\t\t\treturn "elicitation"',
				why: "A legacy client, which never restates its capabilities, is sent a form it may not show, and its call is left waiting."
			},
			{
				file: "packages/grizzle/src/mcp/handler.ts",
				original: ": Rec.isEmptyRecord(modes)",
				replacement: ": true",
				why: "A client declaring URL elicitation alone is sent a form it cannot show."
			},
			{
				file: "packages/grizzle/src/mcp/handler.ts",
				original: '\tif (!("inputResponses" in params)) {\n\t\treturn { kind: "asking" }',
				replacement: '\tif (!("inputResponses" in params)) {\n\t\treturn { kind: "confirmed" }',
				why: "A confirmed write's first call commits before its person is asked."
			},
			{
				file: "packages/grizzle/src/mcp/handler.ts",
				original: '\t\t\t\t: unconfirmed("content")',
				replacement: '\t\t\t\t: { kind: "confirmed" }',
				why: "An accept whose content the form does not take commits, so a client's broken form confirms a write."
			},
			{
				file: "packages/grizzle/src/mcp/handler.ts",
				original: '\t\t\treturn unconfirmed("decline")',
				replacement: '\t\t\treturn { kind: "confirmed" }',
				why: "A write its person declines commits."
			},
			{
				file: "packages/grizzle/src/mcp/handler.ts",
				original: "\t\t\t\t\t\t\t\t\t\tjsonText(trusted<WireJson>(args))",
				replacement: '\t\t\t\t\t\t\t\t\t\t"{}"',
				why: "The form asks its person to confirm without stating the call's arguments, so an accept confirms a write they never saw."
			},
			{
				file: "packages/grizzle/src/mcp/handler.ts",
				original: "\tif (!Str.startsWith(open)(value) || !Str.endsWith(close)(value)) {",
				replacement: "\tif (true) {",
				why: "An Mcp-Name in its Base64 sentinel is compared undecoded, so a conforming client's request is refused."
			}
		]
	}
)
