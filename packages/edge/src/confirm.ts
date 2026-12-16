import {
	isObject,
	type Json,
	type JsonObject,
	jsonArray,
	jsonObject,
	writeJson
} from "@bjornpagen/grizzle-text/json"
import { Array as Arr, Number as Num } from "effect"
import type { McpConfirmField } from "#edge/generated.ts"

/**
 * A confirmation form's requested schema (MCP 2026-07-28 elicitation, form mode): a flat object of the fields, each
 * required, a yes or no a boolean, a text a string, a choice a string of its options' values (`oneOf` of `const` and
 * `title`).
 */
export const confirmSchema = (fields: ReadonlyArray<McpConfirmField>): JsonObject =>
	jsonObject([
		["type", "object"],
		[
			"properties",
			jsonObject(
				Arr.map(fields, (field): readonly [string, Json] => [
					field.name,
					jsonObject([
						["type", field.kind === "boolean" ? "boolean" : "string"],
						["title", field.title],
						["description", field.description],
						...(field.kind === "choice"
							? [
									[
										"oneOf",
										jsonArray(
											Arr.map(field.options, (option) =>
												jsonObject([
													["const", option.value],
													["title", option.title]
												])
											)
										)
									] as const
								]
							: [])
					])
				])
			)
		],
		["required", jsonArray(Arr.map(fields, (field) => field.name))]
	])

/**
 * A confirmation form's message: the tool's own words, then the tool's name and the exact arguments of the call it
 * confirms, as their JSON text, so the person reads what will run, verbatim.
 */
export const confirmMessage = (message: string, tool: string, args: Json): string =>
	`${message}\n\n${tool}: ${writeJson(args)}`

/** Whether a form's answer is exactly its fields: its own keys the fields' names, each a value of its field's kind (and every boolean confirmation checked `true`). */
export const confirmAnswered = (fields: ReadonlyArray<McpConfirmField>, content: Json): boolean => {
	if (!isObject(content) || content.members.size !== fields.length) {
		return false
	}
	return Arr.every(fields, (field) => {
		const value = content.members.get(field.name)
		switch (field.kind) {
			case "boolean":
				return value === true
			case "text":
				return typeof value === "string"
			case "choice":
				return (
					typeof value === "string" && Arr.some(field.options, (option) => option.value === value)
				)
		}
	})
}

/** Whether a field's name is one an elicitation form can carry ([A-Za-z0-9_-], 1 to 64 characters). */
const isFieldName = (name: string): boolean =>
	Num.between({ minimum: 1, maximum: 64 })(name.length) &&
	Arr.every(
		Arr.fromIterable(name),
		(c) =>
			(c >= "a" && c <= "z") ||
			(c >= "A" && c <= "Z") ||
			(c >= "0" && c <= "9") ||
			c === "_" ||
			c === "-"
	)

/** Why a confirmation's fields cannot make a form, or none: a name a form cannot carry, or one name twice. */
export const confirmFieldsFault = (fields: ReadonlyArray<McpConfirmField>): string | undefined => {
	const names = new Set<string>()
	for (const field of fields) {
		if (!isFieldName(field.name)) {
			return `field ${field.name} is no form field name`
		}
		if (names.has(field.name)) {
			return `field ${field.name} is asked twice`
		}
		names.add(field.name)
	}
	return undefined
}

/** A confirmation's answer, as the call's retry carries it in `inputResponses.confirm`. */
type Confirmation =
	| { readonly kind: "unasked" }
	| { readonly kind: "malformed" }
	| { readonly kind: "accept"; readonly content: JsonObject }
	| { readonly kind: "decline" }
	| { readonly kind: "cancel" }

/**
 * The call's arguments with every confirmed field's human-entered answer overlaid from `content`:
 * only field names declared in `fields` are written, unconditionally replacing whatever the caller
 * passed in `args`, so the caller can never spoof a human-entered field.
 */
export const confirmMergedArgs = (
	args: Json,
	fields: ReadonlyArray<McpConfirmField>,
	content: JsonObject
): Json => {
	if (fields.length === 0 || !isObject(args)) {
		return args
	}
	const merged = new Map(args.members)
	for (const field of fields) {
		const value = content.members.get(field.name)
		if (value !== undefined) {
			merged.set(field.name, value)
		}
	}
	return jsonObject(merged)
}

/** A placeholder of `field`'s kind, for round-one decoding when the caller omits an elicited field. */
const confirmPlaceholder = (field: McpConfirmField): Json => {
	switch (field.kind) {
		case "boolean":
			return true
		case "text":
			return ""
		case "choice":
			return field.options[0].value
	}
}

/**
 * The call's arguments with any omitted elicited field filled by its kind's placeholder, so round-one
 * decoding still refuses invalid non-elicited arguments before prompting a person, without requiring the
 * caller to fabricate values for fields the person has not entered yet.
 */
export const confirmPrefillArgs = (args: Json, fields: ReadonlyArray<McpConfirmField>): Json => {
	if (fields.length === 0 || !isObject(args)) {
		return args
	}
	const prefilled = new Map(args.members)
	for (const field of fields) {
		if (!prefilled.has(field.name)) {
			prefilled.set(field.name, confirmPlaceholder(field))
		}
	}
	return jsonObject(prefilled)
}

/** The confirmation a tools/call's params carry (MCP 2026-07-28 MRTR, ElicitResult), or none. */
export const confirmationOf = (params: JsonObject): Confirmation => {
	const responses = params.members.get("inputResponses")
	if (responses === undefined) {
		return { kind: "unasked" }
	}
	const answer = isObject(responses) ? responses.members.get("confirm") : undefined
	if (answer === undefined) {
		return isObject(responses) ? { kind: "unasked" } : { kind: "malformed" }
	}
	const action = isObject(answer) ? answer.members.get("action") : undefined
	if (action === "accept") {
		const content = isObject(answer) ? answer.members.get("content") : undefined
		return content === undefined
			? { kind: "accept", content: jsonObject([]) }
			: isObject(content)
				? { kind: "accept", content }
				: { kind: "malformed" }
	}
	return action === "decline"
		? { kind: "decline" }
		: action === "cancel"
			? { kind: "cancel" }
			: { kind: "malformed" }
}

/**
 * Whether a request's client declares form elicitation (`_meta["io.modelcontextprotocol/clientCapabilities"]
 * .elicitation`: `{}`, the form mode's default, or one whose `form` is an object; one holding only `url`, or a `form` of null or false, asks no forms).
 */
export const formElicitation = (params: JsonObject): boolean => {
	const meta = params.members.get("_meta")
	const capabilities =
		meta !== undefined && isObject(meta)
			? meta.members.get("io.modelcontextprotocol/clientCapabilities")
			: undefined
	const elicitation =
		capabilities !== undefined && isObject(capabilities)
			? capabilities.members.get("elicitation")
			: undefined
	if (elicitation === undefined || !isObject(elicitation)) {
		return false
	}
	const form = elicitation.members.get("form")
	return elicitation.members.size === 0 || (form !== undefined && isObject(form))
}
