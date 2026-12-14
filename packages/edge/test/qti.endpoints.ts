/**
 * A hand-written endpoints module, as Grizzle.Emit.Endpoints would emit it beside a generated `qti.schema.g.js`
 * (docs/generated-module.md, packages/edge/src/generated.ts), until the engine emits real ones: login `web`, role
 * `author` whose claims are a Clerk session's `sub`, a `user_` id, and four programs over a relation Item: its CRUD list
 * (a read) and insert (a write refused for Item's key), each an HTTP endpoint and a tool of MCP endpoint `qti`, the list
 * rendering an MCP Apps view; its CRUD get (`GET /web/author/items/{id}`, the item's object or NoRow, 404, by
 * `theRow`, as `authorize.get` answers); and a declared read, the items of a title (its rows, none included). Its programs' statements are placeholders: the edge never reads them, and the model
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
import { theRow } from "#edge/authorize.ts"
import type { CallError } from "#edge/errors.ts"
import type { EndpointCall, Endpoints } from "#edge/generated.ts"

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
	cardinality: "Many",
	children: [],
	decode: () => []
}

/** Item's CRUD get: the item of an id, by Item's key, read as rows (none where no item has the id). */
export const getItem: R.Read<{ readonly id: string }, ReadonlyArray<Item>, "web", "author"> = {
	tag: "Read",
	name: "Item.get",
	logins: ["web"],
	roles: ["author"],
	prepared: { statement: statement("s-item-get"), encode: () => encoded([]) },
	gate: { tag: "Ungated" },
	cardinality: "Many",
	children: [],
	decode: () => []
}

/** A declared read: the items of a title, in key order. */
export const titledItems: R.Read<
	{ readonly title: string },
	ReadonlyArray<Item>,
	"web",
	"author"
> = {
	tag: "Read",
	name: "Item.titled",
	logins: ["web"],
	roles: ["author"],
	prepared: { statement: statement("s-item-titled"), encode: () => encoded([]) },
	gate: { tag: "Ungated" },
	cardinality: "Many",
	children: [],
	decode: () => []
}

/** Item's key: the refusals of Item.key name the violating item by its id. */
type ItemKeys = { readonly "Item.key": { readonly id: string } }

/** An Item.key violating key's JSON. */
export const itemKeyJson = (key: { readonly id: string }) =>
	R.json.object([["id", R.json.of.text(key.id)]])

export const insertItem: R.Write<Item, { readonly inserted: Item }, ItemKeys, "web", "author"> = {
	tag: "Write",
	name: "Item.insert",
	logins: ["web"],
	roles: ["author"],
	calls: { author: { statement: statement("s-item-insert"), encode: () => encoded([]) } },
	reads: [],
	outcome: () => ({ inserted: { id: "", title: "" } }),
	footprint: { fixed: 3, perRow: [] },
	refusals: []
}

/** The author's claims: a verified credential's `token.sub`, a `user_` id (its claims declaration's source: the token). */
export const author: R.Role<"web", "author", AuthorClaims> = {
	login: "web",
	name: "author",
	dbRole: "qti_author",
	json: (claims) => writeJson(jsonObject([["sub", claims.sub]])),
	claims: (payload) => {
		const token = payload.members.get("token")
		const sub = token !== undefined && isObject(token) ? token.members.get("sub") : undefined
		return typeof sub === "string" && isIdOf("user_", sub)
			? encoded({ sub })
			: refused(["token", "sub"], "is no user_ id")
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

export const itemJson = (item: Item): Json =>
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

/** The get's input: the item's id. */
export const idOf = (json: Json): R.Encoded<{ readonly id: string }> => {
	const id = isObject(json) ? json.members.get("id") : undefined
	return typeof id === "string" ? encoded({ id }) : refused(["id"], "a text")
}

/** The titled read's input: the title. */
export const titleOf = (json: Json): R.Encoded<{ readonly title: string }> => {
	const title = isObject(json) ? json.members.get("title") : undefined
	return typeof title === "string" ? encoded({ title }) : refused(["title"], "is no text")
}

/** The titled read's output as JSON: its rows, an array, none included. */
export const rowsJson = (rows: ReadonlyArray<Item>): Json => jsonArray(Arr.map(rows, itemJson))

/**
 * How the module's calls run: in a generated module, `R.read(listItems, {}, who)`, `R.read(getItem, { id }, who)`,
 * `R.read(titledItems, { title }, who)` and `R.write(insertItem, item, who)`; in a test, a model's.
 */
export interface Runs<S> {
	readonly list: (
		who: R.Principal<"web", "author">
	) => Effect.Effect<ReadonlyArray<Item>, CallError, S>
	readonly get: (
		id: string,
		who: R.Principal<"web", "author">
	) => Effect.Effect<ReadonlyArray<Item>, CallError, S>
	readonly titled: (
		title: string,
		who: R.Principal<"web", "author">
	) => Effect.Effect<ReadonlyArray<Item>, CallError, S>
	readonly insert: (
		item: Item,
		who: R.Principal<"web", "author">
	) => Effect.Effect<{ readonly inserted: Item }, CallError, S>
}

/** The author's authorization of a call: the claims decoded, then the call, its principal fixed. */
const authorized =
	<S>(call: (who: R.Principal<"web", "author">) => EndpointCall<S>) =>
	(payload: JsonObject): R.Encoded<EndpointCall<S>> => {
		const claims = author.claims(payload)
		return claims.tag === "Encoded" ? encoded(call(R.principal(author, claims.value))) : claims
	}

/** The list's input: none. */
export const encodedEmpty: R.Encoded<Record<string, never>> = encoded({})

/** The list's output as JSON. */
export const listJson = (rows: ReadonlyArray<Item>): Json =>
	jsonObject([["rows", jsonArray(Arr.map(rows, itemJson))]])

/** The insert's output as JSON. */
export const insertedJson = (outcome: { readonly inserted: Item }): Json =>
	jsonObject([["inserted", itemJson(outcome.inserted)]])

export const endpointsOver = <S>(runs: Runs<S>): Endpoints<"web", S> => ({
	login: web,
	http: [
		{
			method: "GET",
			path: "/web/author/items/{id}",
			role: "author",
			program: getItem,
			segments: [
				{ kind: "literal", text: "web" },
				{ kind: "literal", text: "author" },
				{ kind: "literal", text: "items" },
				{ kind: "member", name: "id", json: "string" }
			],
			authorize: authorized((who) => ({
				input: (json) => {
					const id = idOf(json)
					return id.tag === "InputRefused"
						? id
						: encoded({ run: runs.get(id.value.id, who).pipe(theRow, Effect.map(itemJson)) })
				}
			})),
			inputSchema: jsonObject([
				["type", "object"],
				["properties", jsonObject([["id", jsonObject([["type", "string"]])]])],
				["required", jsonArray(["id"])],
				["additionalProperties", false]
			]),
			outputSchema: itemSchema,
			maxBodyBytes: 64
		},
		{
			method: "POST",
			path: "/web/author/Item.titled",
			role: "author",
			program: titledItems,
			segments: [
				{ kind: "literal", text: "web" },
				{ kind: "literal", text: "author" },
				{ kind: "literal", text: "Item.titled" }
			],
			authorize: authorized((who) => ({
				input: (json) => {
					const title = titleOf(json)
					return title.tag === "InputRefused"
						? title
						: encoded({ run: Effect.map(runs.titled(title.value.title, who), rowsJson) })
				}
			})),
			inputSchema: jsonObject([
				["type", "object"],
				["properties", jsonObject([["title", text]])],
				["required", jsonArray(["title"])],
				["additionalProperties", false]
			]),
			outputSchema: jsonObject([
				["type", "array"],
				["items", itemSchema]
			]),
			maxBodyBytes: 256
		},
		{
			method: "POST",
			path: "/web/author/Item.list",
			role: "author",
			program: listItems,
			segments: [
				{ kind: "literal", text: "web" },
				{ kind: "literal", text: "author" },
				{ kind: "literal", text: "Item.list" }
			],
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
		},
		{
			method: "POST",
			path: "/web/author/Item.insert",
			role: "author",
			program: insertItem,
			segments: [
				{ kind: "literal", text: "web" },
				{ kind: "literal", text: "author" },
				{ kind: "literal", text: "Item.insert" }
			],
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
					endpoint: "/web/author/Item.list",
					ui: { kind: "app", resource: "items", visibility: ["model", "app"] },
					confirm: { kind: "none" }
				},
				{
					name: "insert_item",
					title: "Insert an item.",
					endpoint: "/web/author/Item.insert",
					ui: { kind: "none" },
					confirm: { kind: "none" }
				},
				{
					name: "insert_item_confirmed",
					title: "Insert an item.",
					endpoint: "/web/author/Item.insert",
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
					html: "<!doctype html><html><body><ul id=items></ul></body></html>",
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
})
