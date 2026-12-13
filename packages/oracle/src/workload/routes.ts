import { Array as Arr, Effect, FileSystem, Option, Order, String as Str } from "effect"
import { isObject, itemsOf, type Json, jsonNull, member, parseJson, resolve } from "#oracle/json.ts"

/** The event that ends a route's answer as a workload reads it. */
export type StreamEnd = "end" | "ready"

/**
 * One route a login serves, as its OpenAPI document states it: `POST <path>`, the program's wire digest every call
 * names in its `grizzle-wire` header, its request body's schema, and the
 * document it is read against (its `$ref`s' root).
 */
export interface Route {
	readonly path: string
	readonly operation: string
	readonly wire: string
	/**
	 * The event after which its answer's stream has no more for a workload: `ready` for a live read, which streams
	 * changes on after it, else `end` (`end` and `error` always end a stream).
	 */
	readonly ends: StreamEnd
	readonly body: Json
	readonly document: Json
}

/** The `grizzle-wire` header's const among an operation's parameters, or the empty text where it names none. */
const wireOf = (operation: Json): string => {
	const parameters = member(operation, "parameters")
	const list = Option.match(parameters, { onNone: () => [], onSome: itemsOf })
	for (const parameter of list) {
		if (Option.contains(member(parameter, "name"), "grizzle-wire")) {
			const value = Option.flatMap(member(parameter, "schema"), (s) => member(s, "const"))
			if (Option.isSome(value) && typeof value.value === "string") {
				return value.value
			}
		}
	}
	return ""
}

/**
 * The schema a `$ref` names, its own `$ref`s followed to the schema that states members (an event's component refers
 * to the shared component of the same shape), stopping at a reference already followed.
 */
const followed = (document: Json, ref: string): Option.Option<Json> => {
	const seen = new Set<string>()
	let at = ref
	let found = resolve(document, at)
	for (;;) {
		seen.add(at)
		const next = Option.flatMap(found, (schema) => member(schema, "$ref"))
		if (Option.isNone(next) || typeof next.value !== "string" || seen.has(next.value)) {
			return found
		}
		at = next.value
		found = resolve(document, at)
	}
}

/**
 * The event that ends an operation's answer, read from its document: a `ready` event whose `x-stream` names no event
 * after it is a live read's, whose stream goes on with changes, so a workload stops there; an answered read's `ready`
 * names its `end`, and a write has none.
 */
const endsOf = (document: Json, operation: Json): StreamEnd => {
	const inner = (key: string) => (value: Json) => member(value, key)
	const live = member(operation, "responses").pipe(
		Option.flatMap(inner("200")),
		Option.flatMap(inner("content")),
		Option.flatMap(inner("text/event-stream")),
		Option.flatMap(inner("itemSchema")),
		Option.flatMap(inner("discriminator")),
		Option.flatMap(inner("mapping")),
		Option.flatMap(inner("ready")),
		Option.flatMap((ref) => (typeof ref === "string" ? followed(document, ref) : Option.none())),
		Option.flatMap(inner("x-stream")),
		Option.filter((stream) => Option.isNone(member(stream, "next"))),
		Option.isSome
	)
	return live ? "ready" : "end"
}

/** The routes of one OpenAPI document, in path order. */
export const routesOf = (document: Json): ReadonlyArray<Route> => {
	const paths = member(document, "paths")
	if (Option.isNone(paths) || !isObject(paths.value)) {
		return []
	}
	const table = paths.value
	const keys: ReadonlyArray<string> = [...table.members.keys()]
	return Arr.flatMap(Arr.sort(keys, Order.String), (path: string) => {
		const post = member(table.members.get(path) ?? jsonNull, "post")
		if (Option.isNone(post)) {
			return []
		}
		const operation = post.value
		const body = Option.flatMap(member(operation, "requestBody"), (b) =>
			Option.flatMap(member(b, "content"), (c) =>
				Option.flatMap(member(c, "application/json"), (j) => member(j, "schema"))
			)
		)
		const route: Route = {
			path,
			operation: Option.match(member(operation, "operationId"), {
				onNone: () => path,
				onSome: (id) => (typeof id === "string" ? id : path)
			}),
			wire: wireOf(operation),
			ends: endsOf(document, operation),
			body: Option.getOrElse(body, (): Json => jsonNull),
			document
		}
		return [route]
	})
}

/**
 * Every route of every OpenAPI document a configuration's migrations directory holds (`<schema>/openapi/<login>.json`),
 * in path order: what a workload calls.
 */
export const routesIn = Effect.fn("routesIn")(function* (migrations: string) {
	const fs = yield* FileSystem.FileSystem
	if (!(yield* fs.exists(migrations))) {
		const none: ReadonlyArray<Route> = []
		return none
	}
	const files = (listed: ReadonlyArray<string>) =>
		Arr.sort(
			Arr.filter(
				listed,
				(path) => Str.includes("/openapi/")(`/${path}`) && Str.endsWith(".json")(path)
			),
			Order.String
		)
	const listed = yield* fs.readDirectory(migrations, { recursive: true })
	const documents = yield* Effect.forEach(files(listed), (file) =>
		Effect.map(fs.readFileString(`${migrations}/${file}`), parseJson)
	)
	return Arr.flatMap(documents, (document) =>
		Option.isSome(document) ? routesOf(document.value) : []
	)
})
