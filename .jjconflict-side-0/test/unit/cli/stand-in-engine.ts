/**
 * A stand-in for grizzle-compile in the command line's tests: a Node program that keeps the exchange packages/engine/src/protocol.ts states (one
 * request line read from standard input, one answer line written to standard output for it, exit 0 at the end of the
 * input) and answers by its one argument:
 *
 * - `generate`: every module some installation's EmitMap names, its pair a pure function of the request (the module,
 *   and the roots that emit it), and per installation one MCP document and its admin module;
 * - `refuse:<name>`: a refusal GZ0199 at the first node of the first installation's desc whose `name` is `<name>`;
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
 * - `wrong-*`: a folder whose snapshot disagrees with the requested installation, generation or format;
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
 * - `wrong-*`: a folder whose snapshot disagrees with the requested installation, generation or format;
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
 * - `wrong-*`: a folder whose snapshot disagrees with the requested installation, generation or format;
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
 * - `wrong-*`: a folder whose snapshot disagrees with the requested installation, generation or format;
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * - `ice`: an internal compiler error.
 *
 * It reads no file and no environment, as the engine.
 */

import { text as streamText } from "node:stream/consumers"
import { compareText, jsonString, readCanonical, textOf } from "@bjornpagen/grizzle-engine/protocol"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import { sha256 } from "@bjornpagen/grizzle-text/sha256"
=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

/**
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
 * A migrateNew or plan answer: the snapshot after an installation's draft is `{"description": <the SHA-256 of its
 * description's canonical text>}`, so an unchanged description drafts nothing; a fresh or changed one drafts one
 * file, `1.sql`; a drop of `Nope` is refused at its authorization path; plan is breaking exactly when the
 * authorization drops anything, naming the drops.
 */
const draftAnswer = (kind: "migrateNew" | "plan", request: unknown): string => {
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * An unchanged description under the same advice mode drafts nothing. A different advice mode alone writes
 * the next snapshot and no SQL. A drop of Nope is refused, and a plan with any drop is breaking.
 */
const draftAnswer = (kind: "migrateNew" | "plan", request: unknown, mode: string): string => {
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	const authorization = field(request, "authorization")
	const drops = items(field(authorization, "drops"))
	const refused = Arr.findFirstIndex(drops, (d) => d === "Nope")
	if (refused._tag === "Some") {
		return `{"kind":"refused","refusals":[{"at":{"kind":"authorization","path":"$.drops[${refused.value}]"},"code":"GZ0198","message":"Nope names nothing the schema holds"}]}`
	}
	const installations = items(field(request, "installations"))
	if (kind === "plan") {
		const verdict =
			drops.length > 0
				? `{"kind":"breaking","objects":[${Arr.join(
						Arr.map(drops, (d) => jsonString(text(d))),
						","
					)}]}`
				: `{"kind":"compatible"}`
		const plans = Arr.map(installations, (i) => {
			const root = text(field(field(field(i, "input"), "description"), "root"))
			return `{"root":${jsonString(root)},"verdict":${verdict}}`
		})
		return `{"kind":"plans","plans":[${Arr.join(plans, ",")}]}`
	}
	const migrations = Arr.map(installations, (i) => {
		const description = field(field(i, "input"), "description")
		const root = text(field(description, "root"))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
		const digest = sha256(new TextEncoder().encode(textOf(description))).toHex()
		const snapshot = `{"description":${jsonString(digest)}}`
		const history = field(i, "history")
		const committed = field(field(history, "snapshot"), "description")
		const change =
			committed === digest
				? `{"kind":"unchanged"}`
				: `{"files":[{"path":"1.sql","text":${jsonString(`CREATE SCHEMA ${root};\n`)}}],"interface":{"kind":"none"},"kind":"folder","snapshot":${snapshot}}`
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		const previous = field(field(i, "history"), "snapshot")
		const held = field(field(previous, "generation"), "ordinal")
		const ordinal = typeof held === "number" ? held + 1 : 0
		const advice = text(field(i, "planAdvice"))
		const snapshot = textOf({
			adviceMode: advice,
			description:
				(mode === "wrong-description" || mode === "wrong-root") && isRecord(description)
					? { ...description, root: "Other" }
					: description,
			format: mode === "wrong-format" ? "grizzle.interface" : "grizzle.snapshot",
			generation: { ordinal: mode === "wrong-generation" ? ordinal + 1 : ordinal },
			root: mode === "wrong-root" || mode === "wrong-header" ? "Other" : root,
			version: mode === "wrong-version" ? 4 : 5
		})
		const same = textOf(field(previous, "description")) === textOf(description)
		const files = same
			? "[]"
			: `[{"path":"1.sql","text":${jsonString(`CREATE SCHEMA ${root};\n`)}}]`
		const change =
			same && field(previous, "adviceMode") === advice
				? `{"kind":"unchanged"}`
				: `{"files":${files},"interface":{"kind":"none"},"kind":"folder","snapshot":${snapshot}}`
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		return `{"change":${change},"root":${jsonString(root)}}`
	})
	return `{"kind":"migrations","migrations":[${Arr.join(migrations, ",")}]}`
}

const line = (answer: string): string =>
	`{"answer":${answer},"format":"grizzle.engine.answer","version":2}\n`

const answerTo = (requestText: string, mode: string): string => {
	const read = readCanonical(requestText)
	if (read.kind === "malformed") {
		return line(
			`{"code":"GZ0001","kind":"unreadable","message":${jsonString(read.detail)},"path":"$"}`
		)
	}
	const request = field(read.value, "request")
	const kind = field(request, "kind")
	if (kind === "migrateNew" || kind === "plan") {
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
		return line(draftAnswer(kind, request))
	}
	const inputs = items(field(request, "inputs"))
=======
		return line(draftAnswer(kind, request, mode))
	}
	const inputs = Arr.map(items(field(request, "installations")), (i) => field(i, "input"))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
		return line(draftAnswer(kind, request, mode))
	}
	const inputs = Arr.map(items(field(request, "installations")), (i) => field(i, "input"))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
		return line(draftAnswer(kind, request, mode))
	}
	const inputs = Arr.map(items(field(request, "installations")), (i) => field(i, "input"))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
		return line(draftAnswer(kind, request, mode))
	}
	const inputs = Arr.map(items(field(request, "installations")), (i) => field(i, "input"))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	if (mode === "ice") {
		return line(`{"kind":"ice","message":"the stand-in's internal compiler error"}`)
	}
	if (Str.startsWith("refuse:")(mode)) {
		const name = Str.slice("refuse:".length)(mode)
		const desc = field(inputs[0], "description")
		const root = text(field(desc, "root"))
		const node = nodeNamed(desc, name)
		return line(
			`{"kind":"refused","refusals":[{"at":{"kind":"node","node":${node},"root":${jsonString(root)}},"code":"GZ0199","message":${jsonString(`${name} is refused by the stand-in`)}}]}`
		)
	}
	const emitters = new Map<string, Array<string>>()
	const documents: Array<string> = []
	const admin: Array<string> = []
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
	const publications: Array<string> = []
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	const publications: Array<string> = []
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	const publications: Array<string> = []
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	const publications: Array<string> = []
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	for (const input of inputs) {
		const root = text(field(field(input, "description"), "root"))
		for (const e of items(field(field(input, "emit"), "exports"))) {
			const module = text(field(e, "module"))
			emitters.set(module, [...(emitters.get(module) ?? []), root])
		}
		admin.push(
			`{"root":${jsonString(root)},"text":${jsonString(`export const root = ${jsonString(root)}\n`)}}`
		)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
		publications.push(
			`{"root":${jsonString(mode === "publish-unknown" ? "Nowhere" : root)},"text":${jsonString(`{"format":"grizzle.publications","publications":[],"root":${jsonString(root)},"version":1}\n`)}}`
		)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
		publications.push(
			`{"root":${jsonString(mode === "publish-unknown" ? "Nowhere" : root)},"text":${jsonString(`{"format":"grizzle.publications","publications":[],"root":${jsonString(root)},"version":1}\n`)}}`
		)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
		publications.push(
			`{"root":${jsonString(mode === "publish-unknown" ? "Nowhere" : root)},"text":${jsonString(`{"format":"grizzle.publications","publications":[],"root":${jsonString(root)},"version":1}\n`)}}`
		)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
		publications.push(
			`{"root":${jsonString(mode === "publish-unknown" ? "Nowhere" : root)},"text":${jsonString(`{"format":"grizzle.publications","publications":[],"root":${jsonString(root)},"version":1}\n`)}}`
		)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		documents.push(
			`{"kind":"mcp","name":"web","root":${jsonString(root)},"text":${jsonString(`{"root":${jsonString(root)}}\n`)}}`
		)
	}
	const modules = Arr.map(Arr.sort(emitters.keys(), textOrder), (module) => {
		const roots = Arr.join(Arr.dedupe(emitters.get(module) ?? []), ", ")
		return `{"dts":${jsonString(`export declare const roots: string\n`)},"js":${jsonString(`export const roots = ${jsonString(roots)}\n`)},"module":${jsonString(module)}}`
	})
	return line(
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
		`{"admin":[${Arr.join(admin, ",")}],"documents":[${Arr.join(documents, ",")}],"kind":"generated","modules":[${Arr.join(modules, ",")}],"reports":[]}`
=======
		`{"admin":[${Arr.join(admin, ",")}],"documents":[${Arr.join(documents, ",")}],"kind":"generated","modules":[${Arr.join(modules, ",")}],"publications":[${Arr.join(publications, ",")}],"reports":[]}`
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
		`{"admin":[${Arr.join(admin, ",")}],"documents":[${Arr.join(documents, ",")}],"kind":"generated","modules":[${Arr.join(modules, ",")}],"publications":[${Arr.join(publications, ",")}],"reports":[]}`
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
		`{"admin":[${Arr.join(admin, ",")}],"documents":[${Arr.join(documents, ",")}],"kind":"generated","modules":[${Arr.join(modules, ",")}],"publications":[${Arr.join(publications, ",")}],"reports":[]}`
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
		`{"admin":[${Arr.join(admin, ",")}],"documents":[${Arr.join(documents, ",")}],"kind":"generated","modules":[${Arr.join(modules, ",")}],"publications":[${Arr.join(publications, ",")}],"reports":[]}`
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	)
}

const mode = process.argv[2] ?? "generate"
const requests = Str.split("\n")(await streamText(process.stdin))
for (const request of requests) {
	if (request !== "") {
		process.stdout.write(answerTo(request, mode))
	}
}
