/**
 * The lines a lease harness's instance writes on its standard output and the test reads, one JSON value a line: their
 * types, each written by its one encoder (grizzle-text's writeJson over the line's Json) and read back by its one
 * narrowing reader (grizzle-text's readJson, then each member checked), so no line crosses through Effect Schema at
 * run time and a line of another shape is refused naming what it lacks.
 */

import {
	isArray,
	isNumber,
	isObject,
	type Json,
	jsonArray,
	jsonNumber,
	jsonObject,
	readJson,
	writeJson
} from "@bjornpagen/grizzle-text/json"
import { Array as Arr, Option } from "effect"

/** A line read: its value, or why the text is no such line. */
export type LineRead<A> =
	| { readonly tag: "Read"; readonly value: A }
	| { readonly tag: "Refused"; readonly why: string }

/** The programs a den worker calls, as a line names them. */
const PROGRAMS = ["due", "claim", "end", "requeue"] as const

/** One program call as a den instance's worker timed it. */
export interface DenCall {
	readonly program: (typeof PROGRAMS)[number]
	readonly waitMillis: number
	readonly holdMillis: number
}

/** One line a den instance writes: its handler's start, a pass worked, or a pass failed. */
export type DenLine =
	| { readonly _tag: "InHandler"; readonly instance: number; readonly task: string }
	| {
			readonly _tag: "Worked"
			readonly instance: number
			readonly role: string
			readonly ended: ReadonlyArray<string>
			readonly calls: ReadonlyArray<DenCall>
	  }
	| {
			readonly _tag: "Failed"
			readonly instance: number
			readonly role: string
			readonly detail: string
	  }

/** The server slot a call held: the backend its session ran on (its process id), or none, when it leased none. */
export type Slot =
	| { readonly _tag: "Backend"; readonly pid: number }
	| { readonly _tag: "NoSession" }

/** What one call of a lease instance answered, each arm naming the instance, its login's role and the slot. */
export type Answered =
	| {
			readonly _tag: "Ran"
			readonly instance: number
			readonly role: string
			readonly slot: { readonly _tag: "Backend"; readonly pid: number }
	  }
	| {
			readonly _tag: "Failed"
			readonly instance: number
			readonly role: string
			readonly slot: Slot
			readonly detail: string
	  }

const number = (n: number): Json => jsonNumber(String(n))

const slotJson = (slot: Slot): Json =>
	slot._tag === "Backend"
		? jsonObject([
				["_tag", slot._tag],
				["pid", number(slot.pid)]
			])
		: jsonObject([["_tag", slot._tag]])

/** A den instance's line as its JSON text. */
export const denLineText = (line: DenLine): string => {
	switch (line._tag) {
		case "InHandler":
			return writeJson(
				jsonObject([
					["_tag", line._tag],
					["instance", number(line.instance)],
					["task", line.task]
				])
			)
		case "Worked":
			return writeJson(
				jsonObject([
					["_tag", line._tag],
					["instance", number(line.instance)],
					["role", line.role],
					["ended", jsonArray(line.ended)],
					[
						"calls",
						jsonArray(
							Arr.map(line.calls, (call) =>
								jsonObject([
									["program", call.program],
									["waitMillis", number(call.waitMillis)],
									["holdMillis", number(call.holdMillis)]
								])
							)
						)
					]
				])
			)
		case "Failed":
			return writeJson(
				jsonObject([
					["_tag", line._tag],
					["instance", number(line.instance)],
					["role", line.role],
					["detail", line.detail]
				])
			)
	}
}

/** A lease instance's answer as its JSON text. */
export const answeredLine = (answered: Answered): string => {
	switch (answered._tag) {
		case "Ran":
			return writeJson(
				jsonObject([
					["_tag", answered._tag],
					["instance", number(answered.instance)],
					["role", answered.role],
					["slot", slotJson(answered.slot)]
				])
			)
		case "Failed":
			return writeJson(
				jsonObject([
					["_tag", answered._tag],
					["instance", number(answered.instance)],
					["role", answered.role],
					["slot", slotJson(answered.slot)],
					["detail", answered.detail]
				])
			)
	}
}

/** A member of a JSON object, by name. */
const memberOf = (value: Json, name: string): Option.Option<Json> =>
	isObject(value) ? Option.fromUndefinedOr(value.members.get(name)) : Option.none()

const textOf = (value: Json, name: string): Option.Option<string> =>
	Option.flatMap(memberOf(value, name), (m) =>
		typeof m === "string" ? Option.some(m) : Option.none()
	)

const finiteOf = (value: Json, name: string): Option.Option<number> =>
	Option.flatMap(memberOf(value, name), (m) => {
		const n = isNumber(m) ? Number(m.text) : Number.NaN
		return Number.isFinite(n) ? Option.some(n) : Option.none()
	})

const integerOf = (value: Json, name: string): Option.Option<number> =>
	Option.filter(finiteOf(value, name), Number.isSafeInteger)

const listOf = <A>(
	value: Json,
	name: string,
	item: (j: Json) => Option.Option<A>
): Option.Option<ReadonlyArray<A>> =>
	Option.flatMap(memberOf(value, name), (m) =>
		isArray(m) ? Option.all(Arr.map(m.items, item)) : Option.none()
	)

const callOf = (j: Json): Option.Option<DenCall> =>
	Option.all({
		program: Option.flatMap(textOf(j, "program"), (p) => Arr.findFirst(PROGRAMS, (q) => q === p)),
		waitMillis: finiteOf(j, "waitMillis"),
		holdMillis: finiteOf(j, "holdMillis")
	})

const backendOf = (j: Json): Option.Option<{ readonly _tag: "Backend"; readonly pid: number }> =>
	Option.filter(textOf(j, "_tag"), (t) => t === "Backend").pipe(
		Option.flatMap(() => integerOf(j, "pid")),
		Option.map((pid) => ({ _tag: "Backend" as const, pid }))
	)

const slotOf = (j: Json): Option.Option<Slot> =>
	Option.orElse(backendOf(j), () =>
		Option.filter(textOf(j, "_tag"), (t) => t === "NoSession").pipe(
			Option.map((): Slot => ({ _tag: "NoSession" }))
		)
	)

/** Reads one line: its JSON, then `shape` over it; a text that is no JSON, or no such line, is refused. */
const lineRead = <A>(
	text: string,
	what: string,
	shape: (j: Json) => Option.Option<A>
): LineRead<A> => {
	const parsed = readJson(text)
	if (parsed.tag === "Refused") {
		return { tag: "Refused", why: `${what}: no JSON at ${String(parsed.fault.at)}: ${text}` }
	}
	return Option.match(shape(parsed.value), {
		onNone: () => ({ tag: "Refused", why: `${what} of no such shape: ${text}` }),
		onSome: (value) => ({ tag: "Read", value })
	})
}

/** A den instance's line, read back. */
export const readDenLine = (text: string): LineRead<DenLine> =>
	lineRead(text, "a den instance's line", (j): Option.Option<DenLine> => {
		const tag = Option.getOrElse(textOf(j, "_tag"), () => "")
		switch (tag) {
			case "InHandler":
				return Option.map(
					Option.all({ instance: integerOf(j, "instance"), task: textOf(j, "task") }),
					(m): DenLine => ({ _tag: "InHandler", ...m })
				)
			case "Worked":
				return Option.map(
					Option.all({
						instance: integerOf(j, "instance"),
						role: textOf(j, "role"),
						ended: listOf(j, "ended", (e) =>
							typeof e === "string" ? Option.some(e) : Option.none()
						),
						calls: listOf(j, "calls", callOf)
					}),
					(m): DenLine => ({ _tag: "Worked", ...m })
				)
			case "Failed":
				return Option.map(
					Option.all({
						instance: integerOf(j, "instance"),
						role: textOf(j, "role"),
						detail: textOf(j, "detail")
					}),
					(m): DenLine => ({ _tag: "Failed", ...m })
				)
			default:
				return Option.none()
		}
	})

/** A lease instance's answer, read back. */
export const readAnswered = (text: string): LineRead<Answered> =>
	lineRead(text, "a lease instance's answer", (j): Option.Option<Answered> => {
		const tag = Option.getOrElse(textOf(j, "_tag"), () => "")
		const common = Option.all({ instance: integerOf(j, "instance"), role: textOf(j, "role") })
		switch (tag) {
			case "Ran":
				return Option.map(
					Option.all({ common, slot: Option.flatMap(memberOf(j, "slot"), backendOf) }),
					(m): Answered => ({ _tag: "Ran", ...m.common, slot: m.slot })
				)
			case "Failed":
				return Option.map(
					Option.all({
						common,
						slot: Option.flatMap(memberOf(j, "slot"), slotOf),
						detail: textOf(j, "detail")
					}),
					(m): Answered => ({ _tag: "Failed", ...m.common, slot: m.slot, detail: m.detail })
				)
			default:
				return Option.none()
		}
	})
