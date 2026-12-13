/**
 * A stand-in for grizzle-compile in the command line's tests: a Node program that keeps docs/engine.md's exchange (one
 * request line read from standard input, one answer line written to standard output for it, exit 0 at the end of the
 * input) and answers by its one argument:
 *
 * - `generate`: every module some installation's EmitMap names, its pair a pure function of the request (the module,
 *   the roots that emit it, and each installation's history kind), and one MCP document per installation;
 * - `refuse:<name>`: a refusal GZ0199 at the first node of the first installation's desc whose `name` is `<name>`;
 * - `ice`: an internal compiler error.
 *
 * It reads no file and no environment, as the engine.
 */

import { text as streamText } from "node:stream/consumers"
import { compareText, jsonString, readCanonical } from "@bjornpagen/grizzle-engine/protocol"
import { Array as Arr, Order, Predicate, Record as Rec, String as Str } from "effect"

type JsonRecord = Readonly<Record<string, unknown>>

const textOrder: Order.Order<string> = Order.make(compareText)

const isRecord = (v: unknown): v is JsonRecord => Predicate.isObject(v) && !Arr.isArray(v)

const field = (v: unknown, name: string): unknown => (isRecord(v) ? v[name] : undefined)

const items = (v: unknown): ReadonlyArray<unknown> => (Arr.isArray(v) ? v : [])

const text = (v: unknown): string => (Predicate.isString(v) ? v : "")

/** The preorder index of the first object of `desc` whose `name` is `name`, objects numbered as docs/desc.md numbers them. */
const nodeNamed = (desc: unknown, name: string): number => {
	let index = 0
	let found = -1
	const walk = (v: unknown): void => {
		if (Arr.isArray(v)) {
			for (const item of v) {
				walk(item)
			}
			return
		}
		if (!isRecord(v)) {
			return
		}
		if (found === -1 && v["name"] === name) {
			found = index
		}
		index += 1
		for (const k of Arr.sort(Rec.keys(v), textOrder)) {
			walk(v[k])
		}
	}
	walk(desc)
	return found
}

const line = (answer: string): string =>
	`{"answer":${answer},"format":"grizzle.engine.answer","version":1}\n`

const answerTo = (request: string, mode: string): string => {
	const read = readCanonical(request)
	if (read.kind === "malformed") {
		return line(
			`{"code":"GZ0001","kind":"unreadable","message":${jsonString(read.detail)},"path":"$"}`
		)
	}
	const installations = items(field(field(read.value, "request"), "installations"))
	if (mode === "ice") {
		return line(`{"kind":"ice","message":"the stand-in's internal compiler error"}`)
	}
	if (Str.startsWith("refuse:")(mode)) {
		const name = Str.slice("refuse:".length)(mode)
		const desc = field(field(installations[0], "input"), "description")
		const root = text(field(desc, "root"))
		const node = nodeNamed(desc, name)
		return line(
			`{"kind":"refused","refusals":[{"code":"GZ0199","message":${jsonString(`${name} is refused by the stand-in`)},"node":${node},"root":${jsonString(root)}}]}`
		)
	}
	const emitters = new Map<string, Array<string>>()
	const documents: Array<string> = []
	for (const installation of installations) {
		const input = field(installation, "input")
		const root = text(field(field(input, "description"), "root"))
		const history = text(field(field(installation, "history"), "kind"))
		for (const e of items(field(field(input, "emit"), "exports"))) {
			const module = text(field(e, "module"))
			emitters.set(module, [...(emitters.get(module) ?? []), `${root} (${history})`])
		}
		documents.push(
			`{"kind":"mcp","name":"web","root":${jsonString(root)},"text":${jsonString(`{"root":${jsonString(root)}}\n`)}}`
		)
	}
	const modules = Arr.map(Arr.sort(emitters.keys(), textOrder), (module) => {
		const roots = Arr.join(Arr.dedupe(emitters.get(module) ?? []), ", ")
		return `{"dts":${jsonString(`export declare const roots: string\n`)},"js":${jsonString(`export const roots = ${jsonString(roots)}\n`)},"module":${jsonString(module)}}`
	})
	return line(
		`{"documents":[${Arr.join(documents, ",")}],"kind":"generated","modules":[${Arr.join(modules, ",")}]}`
	)
}

const mode = process.argv[2] ?? "generate"
const requests = Str.split("\n")(await streamText(process.stdin))
for (const request of requests) {
	if (request !== "") {
		process.stdout.write(answerTo(request, mode))
	}
}
