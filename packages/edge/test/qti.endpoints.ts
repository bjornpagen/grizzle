/**
 * A hand-written endpoints module, as Grizzle.Emit.Endpoints would emit it beside a generated `qti.schema.g.js`
 * (docs/generated-module.md, packages/edge/src/generated.ts), until the engine emits real ones: login `web`, role
 * `author` whose claims are a Clerk session's `sub`, a `user_` id, and two programs over a relation Item, its CRUD list
 * (a read) and insert (a write refused for Item's key), each an HTTP endpoint and a tool of MCP endpoint `qti`, the list
 * rendering an MCP Apps view. Its programs' statements are placeholders: the edge never reads them, and the model
 * runtime (edge.fixtures.ts) runs the programs by name.
 */

import * as R from "@bjornpagen/grizzle-run"
import {
	isObject,
	type Json,
	type JsonObject,
	jsonArray,
	jsonNumber,
	jsonObject,
	writeJson
} from "@bjornpagen/grizzle-text/json"
import { Array as Arr, Effect, String as Str } from "effect"
import { documentOf } from "#edge-test/document.fixtures.ts"
import type { CallError } from "#edge/errors.ts"
import type { EndpointCall, Endpoints, ToolCall } from "#edge/generated.ts"

/** A placeholder statement, never sent. */
const statement = (name: string): R.Statement => ({
	name,
	text: "SELECT 1",
	advice: "",
	params: [],
	columns: []
})

const encoded = <A>(value: A): R.Encoded<A> => ({ tag: "Encoded", value })
const refused = (path: ReadonlyArray<string>, fault: string): R.Encoded<never> => ({
	tag: "InputRefused",
	fault: { path, fault }
})

export interface Item {
	readonly id: string
	readonly title: string
}

interface AuthorClaims {
	readonly sub: string
}

/** Whether a text is `prefix` and then one to 32 ASCII letters or digits. */
const isIdOf = (prefix: string, text: string): boolean => {
	const rest = Str.slice(prefix.length)(text)
	return (
		Str.startsWith(prefix)(text) &&
		rest.length >= 1 &&
		rest.length <= 32 &&
		Arr.every(
			Arr.fromIterable(rest),
			(c) => (c >= "0" && c <= "9") || (c >= "a" && c <= "z") || (c >= "A" && c <= "Z")
		)
	)
}

export const listItems: R.Read<Record<string, never>, ReadonlyArray<Item>, "web", "author"> = {
	tag: "Read",
	name: "Item.list",
	logins: ["web"],
	roles: ["author"],
	prepared: { statement: statement("s-item-list"), encode: () => encoded([]) },
	gate: { tag: "Ungated" },
	patterns: [],
	cardinality: "Many",
	children: [],
	decode: () => []
}

/** Item's key: the refusals of Item.key name the violating item by its id. */
type ItemKeys = { readonly "Item.key": { readonly id: string } }

/** An Item.key violating key's JSON. */
export const itemKeyJson = (key: { readonly id: string }) =>
	R.json.object([["id", R.json.of.text(key.id)]])

export const insertItem: R.Write<
	Item,
	{ readonly inserted: Item },
	ItemKeys,
	"web",
	"author",
	readonly []
> = {
	tag: "Write",
	name: "Item.insert",
	logins: ["web"],
	roles: ["author"],
	calls: { author: { statement: statement("s-item-insert"), encode: () => encoded([]) } },
	outcome: () => ({ inserted: { id: "", title: "" } }),
	expected: [],
	footprint: { fixed: 3, perRow: [] },
	wakes: [],
	refusals: [],
	patterns: []
}

/**
 * Item.publish: an insert a person confirms (the confirmed tool's program), so, as the engine's GZ0806 holds, no
 * declared HTTP route calls it: it is reached only as its MCP tool.
 */
const publishItem: R.Write<
	Item,
	{ readonly inserted: Item },
	ItemKeys,
	"web",
	"author",
	readonly []
> = {
	...insertItem,
	name: "Item.publish"
}

/** The author's claims: a verified credential's `token.sub`, a `user_` id (its claims declaration's source: the token). */
export const author: R.Role<"web", "author", AuthorClaims, false> = {
	login: "web",
	name: "author",
	dbRole: "qti_author",
	admission: { tag: "AllOpen", open: [] },
	readsAttestation: false,
	json: (claims) => writeJson(jsonObject([["sub", claims.sub]])),
	claims: (payload) => {
		const token = payload.members.get("token")
		const sub = token !== undefined && isObject(token) ? token.members.get("sub") : undefined
		return typeof sub === "string" && isIdOf("user_", sub)
			? encoded({ sub })
			: refused(["token", "sub"], "is no user_ id")
	}
}

/** A reviewer's claims: the token's `sub` and the Grant's `client_id`, as a role whose claims read `Grant.client_id` decodes them. */
interface ReviewerClaims {
	readonly sub: string
	readonly client: string
}

/**
 * A role whose claims read the Grant's `client_id` from the token (metis's reviewer, its audit recording the client): a
 * Clerk OAuth grant's payload holds it, a session token's does not, so a session caller is no reviewer.
 */
export const reviewer: R.Role<"web", "reviewer", ReviewerClaims, false> = {
	login: "web",
	name: "reviewer",
	dbRole: "qti_reviewer",
	admission: { tag: "AllOpen", open: [] },
	readsAttestation: false,
	json: (claims) =>
		writeJson(
			jsonObject([
				["client", claims.client],
				["sub", claims.sub]
			])
		),
	claims: (payload) => {
		const token = payload.members.get("token")
		const sub = token !== undefined && isObject(token) ? token.members.get("sub") : undefined
		const client =
			token !== undefined && isObject(token) ? token.members.get("client_id") : undefined
		return typeof sub !== "string" || !isIdOf("user_", sub)
			? refused(["token", "sub"], "is no user_ id")
			: typeof client !== "string" || client === ""
				? refused(["token", "client_id"], "is no Grant client_id")
				: encoded({ sub, client })
	}
}

const web: R.Login<"web", { readonly author: typeof author }> = {
	name: "web",
	bindingFormatVersion: 1,
	fingerprint: "fixture",
	contractId: "fixture",
	connections: 1,
	loadConnections: 1,
	slaMillis: 2000,
	fence: { sqlstate: "GZ001", constraint: "grizzle__fence", diagnose: statement("s-diagnose") },
	domains: [],
	callGate: { utility: "LOCK TABLE internals.call_gate IN ACCESS SHARE MODE" },
	prologue: statement("s-prologue"),
	handshake: statement("s-handshake"),
	cacheProbe: { read: statement("s-probe-read"), bump: statement("s-probe-bump") },
	lease: statement("s-lease"),
	verifier: { lockKey: "1", record: statement("s-record"), cases: [] },
	roles: { author }
}

const text = jsonObject([["type", "string"]])

const itemSchema = jsonObject([
	["type", "object"],
	[
		"properties",
		jsonObject([
			["id", text],
			["title", text]
		])
	],
	["required", jsonArray(["id", "title"])],
	["additionalProperties", false]
])

const itemJson = (item: Item): Json =>
	jsonObject([
		["id", item.id],
		["title", item.title]
	])

/** The JSON of an Item, or the member it fails at. */
export const itemOf = (json: Json): R.Encoded<Item> => {
	if (!isObject(json)) {
		return refused([], "is no object")
	}
	const id = json.members.get("id")
	const title = json.members.get("title")
	if (typeof id !== "string" || !isIdOf("i_", id)) {
		return refused(["id"], "is no i_ id")
	}
	return typeof title === "string" ? encoded({ id, title }) : refused(["title"], "is no text")
}

/**
 * How the module's calls run: in a generated module, `R.read(listItems, {}, who)` and `R.write(insertItem, item, who)`;
 * in a test, a model's.
 */
export interface Runs<S> {
	readonly list: (
		who: R.Principal<"web", "author">
	) => Effect.Effect<ReadonlyArray<Item>, CallError, S>
	readonly insert: (
		item: Item,
		who: R.Principal<"web", "author">
	) => Effect.Effect<{ readonly inserted: Item }, CallError, S>
}

/** The author's authorization of a call: the claims decoded, then the call, its principal fixed. */
const authorized =
	<S>(call: (who: R.Principal<"web", "author">) => Pick<EndpointCall<S>, "input">) =>
	(payload: JsonObject): R.Encoded<EndpointCall<S>> => {
		const claims = author.claims(payload)
		return claims.tag === "Encoded"
			? encoded({
					viewerHash: "viewer_author",
					admitted: Effect.succeed(authorAdmitted),
					...call(R.principal(author, claims.value))
				})
			: claims
	}

/** The author's verdicts: every program it serves is open (ungated), so every one admits it. */
const authorAdmitted: ReadonlyMap<string, R.Verdict> = new Map(
	Arr.map(
		["Item.list", "Item.insert", "Item.publish"],
		(name) => [name, { tag: "Admitted" }] as const
	)
)

/** The list's input: none. */
export const encodedEmpty: R.Encoded<Record<string, never>> = encoded({})

/** The list's output as JSON. */
export const listJson = (rows: ReadonlyArray<Item>): Json =>
	jsonObject([["rows", jsonArray(Arr.map(rows, itemJson))]])

/** The insert's output as JSON. */
export const insertedJson = (outcome: { readonly inserted: Item }): Json =>
	jsonObject([["inserted", itemJson(outcome.inserted)]])

export const endpointsOver = <S>(runs: Runs<S>): Endpoints<"web", S, false> => {
	const listCall: ToolCall<S> = {
		role: "author",
		readsAttestation: false,
		program: listItems,
		authorize: authorized((who) => ({
			input: () =>
				encoded({
					run: Effect.map(runs.list(who), (rows) =>
						jsonObject([["rows", jsonArray(Arr.map(rows, itemJson))]])
					)
				})
		})),
		inputSchema: jsonObject([
			["type", "object"],
			["properties", jsonObject([])],
			["additionalProperties", false]
		]),
		outputSchema: jsonObject([
			["type", "object"],
			[
				"properties",
				jsonObject([
					[
						"rows",
						jsonObject([
							["type", "array"],
							["items", itemSchema]
						])
					]
				])
			],
			["required", jsonArray(["rows"])]
		]),
		maxBodyBytes: 64
	}
	const insertCall: ToolCall<S> = {
		role: "author",
		readsAttestation: false,
		program: insertItem,
		authorize: authorized((who) => ({
			input: (json) => {
				const item = itemOf(json)
				return item.tag === "InputRefused"
					? item
					: encoded({
							run: Effect.map(runs.insert(item.value, who), (outcome) =>
								jsonObject([["inserted", itemJson(outcome.inserted)]])
							)
						})
			}
		})),
		inputSchema: itemSchema,
		outputSchema: jsonObject([
			["type", "object"],
			["properties", jsonObject([["inserted", itemSchema]])],
			["required", jsonArray(["inserted"])],
			["maxProperties", jsonNumber("1")]
		]),
		maxBodyBytes: 512
	}
	const publishCall: ToolCall<S> = { ...insertCall, program: publishItem }
	return {
		login: web,
		readsAttestation: false,
		http: [
			{
				method: "GET",
				path: "/web/author/items/{id}",
				role: "author",
				readsAttestation: false,
				program: listItems,
				segments: [
					{ kind: "literal", text: "web" },
					{ kind: "literal", text: "author" },
					{ kind: "literal", text: "items" },
					{ kind: "member", name: "id", json: "string" }
				],
				query: [],
				status: 200,
				body: "none",
				cache: { kind: "noCache" },
				ifMatch: { kind: "none" },
				authorize: authorized((who) => ({
					input: (json) => {
						const id = isObject(json) ? json.members.get("id") : null
						return typeof id === "string"
							? encoded({
									run: Effect.map(runs.list(who), (rows) =>
										jsonObject([
											[
												"rows",
												jsonArray(
													Arr.map(
														Arr.filter(rows, (row) => row.id === id),
														itemJson
													)
												)
											]
										])
									)
								})
							: refused(["id"], "a text")
					}
				})),
				inputSchema: jsonObject([
					["type", "object"],
					["properties", jsonObject([["id", jsonObject([["type", "string"]])]])],
					["required", jsonArray(["id"])],
					["additionalProperties", false]
				]),
				outputSchema: jsonObject([["type", "object"]]),
				maxBodyBytes: 64
			},
			{
				...listCall,
				method: "POST",
				path: "/web/author/Item.list",
				segments: [
					{ kind: "literal", text: "web" },
					{ kind: "literal", text: "author" },
					{ kind: "literal", text: "Item.list" }
				],
				query: [],
				status: 200,
				body: "json",
				cache: { kind: "noStore" },
				ifMatch: { kind: "none" }
			},
			{
				...insertCall,
				method: "POST",
				path: "/web/author/Item.insert",
				segments: [
					{ kind: "literal", text: "web" },
					{ kind: "literal", text: "author" },
					{ kind: "literal", text: "Item.insert" }
				],
				query: [],
				status: 200,
				body: "json",
				cache: { kind: "noStore" },
				ifMatch: { kind: "none" }
			}
		],
		mcp: [
			{
				name: "qti",
				description: "List and insert QTI items.",
				appAccess: "readsAndWrites",
				maxRequestBytes: 4096,
				tools: [
					{
						name: "list_items",
						title: "The items, in key order.",
						call: listCall,
						ui: { kind: "app", resource: "items", visibility: ["model", "app"] },
						confirm: { kind: "none" }
					},
					{
						name: "insert_item",
						title: "Insert an item.",
						call: insertCall,
						ui: { kind: "none" },
						confirm: { kind: "none" }
					},
					{
						name: "insert_item_confirmed",
						title: "Insert an item.",
						call: publishCall,
						ui: { kind: "none" },
						confirm: {
							kind: "elicit",
							message: "Insert this item?",
							fields: [
								{
									kind: "boolean",
									name: "understood",
									title: "I understand",
									description: "The item is published."
								}
							]
						}
					}
				],
				sqlTools: [],
				resources: [
					{
						kind: "app",
						name: "items",
						html: documentOf("<!doctype html><html><body><ul id=items></ul></body></html>"),
						csp: {
							connectDomains: [],
							resourceDomains: [
								{ kind: "setting", name: "MEDIA_ORIGIN" },
								{ kind: "origin", origin: "https://cdn.example.com" }
							],
							frameDomains: [],
							baseUriDomains: []
						},
						permissions: {
							camera: false,
							microphone: false,
							geolocation: false,
							clipboardWrite: true
						},
						border: "visible"
					},
					{
						kind: "text",
						name: "guide",
						text: "Write each item once."
					}
				]
			}
		]
	}
}
