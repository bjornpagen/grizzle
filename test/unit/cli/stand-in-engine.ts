/**
 * A stand-in for grizzle-compile in the command line's tests: a Node program that keeps the exchange packages/engine/src/protocol.ts states (one
 * request line read from standard input, one answer line written to standard output for it, exit 0 at the end of the
 * input) and answers by its one argument:
 *
 * - `generate`: every module some installation's EmitMap names, its pair a pure function of the request (the module,
 *   and the roots that emit it), and per installation one MCP document and its admin module;
 * - `refuse:<name>`: a refusal GZ0199 at the first node of the first installation's desc whose `name` is `<name>`;
 * - `wrong-*`: a folder whose snapshot disagrees with the requested installation, generation or format;
 * - `ice`: an internal compiler error.
 *
 * It reads no file and no environment, as the engine (except the `resident-hang-on-marker`,
 * `resident-hold-until-release`, `resident-answer-then-exit-3`, and `resident-answer-then-late-line` test modes, which
 * coordinate via marker/trigger files at `argv[3]`/`argv[4]` so concurrency, interruption, and idle-fault tests observe
 * exact state transitions without sleeping).
 */

import { compareText, jsonString, readCanonical, textOf } from "@bjornpagen/grizzle-engine/protocol"
import * as NodeServices from "@effect/platform-node/NodeServices"
import {
	Array as Arr,
	Deferred,
	Duration,
	Effect,
	FileSystem,
	ManagedRuntime,
	Order,
	Path,
	Predicate,
	Record as Rec,
	Stream,
	String as Str
} from "effect"

/**
 * Waits for `targetFile` to exist using Effect `FileSystem.watch` merged with a low-rate 10 ms fallback tick (avoiding
 * any TOCTOU window between `exists` and `watch` without busy-spinning), and aborts immediately when `stdinClosed`
 * completes (including when the parent test process is SIGKILLed).
 */
const waitForFileOrStdinEnd = (
	targetFile: string,
	stdinClosed: Deferred.Deferred<void>,
	onPresent: () => void
): Effect.Effect<void, never, FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		if (yield* fs.exists(targetFile)) {
			onPresent()
			return
		}
		const fired = yield* Stream.merge(
			fs.watch(path.dirname(targetFile)),
			Stream.tick(Duration.millis(10))
		).pipe(
			Stream.filterEffect(() => fs.exists(targetFile)),
			Stream.take(1),
			Stream.interruptWhen(Deferred.await(stdinClosed)),
			Stream.runCount
		)
		if (fired > 0) {
			onPresent()
		}
	}).pipe(Effect.ignore)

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
 * An unchanged description under the same advice mode drafts nothing. A different advice mode alone writes
 * the next snapshot and no SQL. A drop of Nope is refused, for a draft and a plan alike. A plan's verdict is first
 * where the installation has no committed snapshot, retiring its committed generation where the installation declares
 * a retirement, and beside it otherwise.
 */
const draftAnswer = (kind: "migrateNew" | "plan", request: unknown, mode: string): string => {
	const authorization = field(request, "authorization")
	const drops = items(field(authorization, "drops"))
	const refused = Arr.findFirstIndex(drops, (d) => d === "Nope")
	if (refused._tag === "Some") {
		return `{"kind":"refused","refusals":[{"at":{"kind":"authorization","path":"$.drops[${refused.value}]"},"code":"GZ0198","message":"Nope names nothing the schema holds"}]}`
	}
	const installations = items(field(request, "installations"))
	if (kind === "plan") {
		const plans = Arr.map(installations, (i) => {
			const root = text(field(field(field(i, "input"), "description"), "root"))
			const held = field(field(field(field(i, "history"), "snapshot"), "generation"), "ordinal")
			const verdict =
				typeof held !== "number"
					? `{"kind":"first"}`
					: field(field(i, "retirePredecessor"), "kind") === "predecessor"
						? `{"committed":${String(held)},"conflicts":[{"kind":"notRobust","message":${jsonString(
								`a stand-in conflict on ${root}.Tag`
							)},"relation":${jsonString(`${root}.Tag`)}}],"kind":"retiring"}`
						: `{"committed":${String(held)},"kind":"beside"}`
			return `{"root":${jsonString(root)},"verdict":${verdict}}`
		})
		return `{"kind":"plans","plans":[${Arr.join(plans, ",")}]}`
	}
	if (mode === "breaking-retire") {
		const refusals: Array<string> = []
		for (const i of installations) {
			const description = field(field(i, "input"), "description")
			const root = text(field(description, "root"))
			const at = `{"kind":"node","node":0,"root":${jsonString(root)}}`
			const previous = field(field(i, "history"), "snapshot")
			const held = field(field(previous, "generation"), "ordinal")
			const advice = text(field(i, "planAdvice"))
			const same = textOf(field(previous, "description")) === textOf(description)
			const ret = field(i, "retirePredecessor")
			const retKind = text(field(ret, "kind"))
			const retOrd = field(ret, "ordinal")
			if (typeof held !== "number") {
				if (retKind === "predecessor") {
					refusals.push(
						`{"at":${at},"code":"GZ1018","message":"retirement declared with no committed generation"}`
					)
				}
				continue
			}
			if (same && field(previous, "adviceMode") === advice) {
				if (retKind === "predecessor") {
					const code = retOrd !== held ? "GZ1017" : "GZ1018"
					refusals.push(
						`{"at":${at},"code":${jsonString(code)},"message":"declared retirement not usable on unchanged schema"}`
					)
				}
				continue
			}
			if (retKind !== "predecessor") {
				refusals.push(
					`{"at":${at},"code":"GZ1016","message":"declare a retirement of generation ${String(held)}"}`
				)
			} else if (retOrd !== held) {
				refusals.push(
					`{"at":${at},"code":"GZ1017","message":"declared retirement ordinal ${String(retOrd)} differs from committed ${String(held)}"}`
				)
			}
		}
		if (refusals.length > 0) {
			return `{"kind":"refused","refusals":[${Arr.join(refusals, ",")}]}`
		}
	}
	const migrations = Arr.map(installations, (i) => {
		const description = field(field(i, "input"), "description")
		const root = text(field(description, "root"))
		const previous = field(field(i, "history"), "snapshot")
		const held = field(field(previous, "generation"), "ordinal")
		const ordinal = typeof held === "number" ? held + 1 : 0
		const advice = text(field(i, "planAdvice"))
		const acceptedCount = Str.startsWith("accepted:")(mode)
			? Number(Str.slice("accepted:".length)(mode))
			: 0
		const acceptedEntries =
			Number.isSafeInteger(acceptedCount) && acceptedCount > 0
				? {
						accepted: Array.from({ length: acceptedCount }, (_, k) => ({
							id: Str.padStart(64, "0")(String(k))
						}))
					}
				: {}
		const snapshot = textOf({
			...acceptedEntries,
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
		return `{"change":${change},"root":${jsonString(root)}}`
	})
	return `{"kind":"migrations","migrations":[${Arr.join(migrations, ",")}]}`
}

const line = (answer: string): string =>
	`{"answer":${answer},"format":"grizzle.engine.answer","version":2}\n`

export const answerTo = (requestText: string, mode: string): string => {
	const read = readCanonical(requestText)
	if (read.kind === "malformed") {
		return line(
			`{"code":"GZ0001","kind":"unreadable","message":${jsonString(read.detail)},"path":"$"}`
		)
	}
	const request = field(read.value, "request")
	const kind = field(request, "kind")
	if (kind === "migrateNew" || kind === "plan") {
		return line(draftAnswer(kind, request, mode))
	}
	const inputs = Arr.map(items(field(request, "installations")), (i) => field(i, "input"))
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
	const clients: Array<string> = []
	const documents: Array<string> = []
	const admin: Array<string> = []
	const publications: Array<string> = []
	for (const input of inputs) {
		const root = text(field(field(input, "description"), "root"))
		for (const e of items(field(field(input, "emit"), "exports"))) {
			const module = text(field(e, "module"))
			emitters.set(module, [...(emitters.get(module) ?? []), root])
		}
		admin.push(
			`{"root":${jsonString(root)},"text":${jsonString(`export const root = ${jsonString(root)}\n`)}}`
		)
		clients.push(
			`{"login":"web","root":${jsonString(mode === "client-unknown" ? "Nowhere" : root)},"text":${jsonString(`export const routes = [] as const\n`)}}`
		)
		publications.push(
			`{"root":${jsonString(mode === "publish-unknown" ? "Nowhere" : root)},"text":${jsonString(`{"format":"grizzle.publications","publications":[],"root":${jsonString(root)},"version":1}\n`)}}`
		)
		documents.push(
			`{"kind":"mcp","name":"web","root":${jsonString(root)},"text":${jsonString(`{"root":${jsonString(root)}}\n`)}}`
		)
	}
	const modules = Arr.map(Arr.sort(emitters.keys(), textOrder), (module) => {
		const roots = Arr.join(Arr.dedupe(emitters.get(module) ?? []), ", ")
		return `{"dts":${jsonString(`export declare const roots: string\n`)},"js":${jsonString(`export const roots = ${jsonString(roots)}\n`)},"module":${jsonString(module)}}`
	})
	const reports: Array<string> = []
	if (Str.startsWith("build-report:")(mode)) {
		const engineId = Str.slice("build-report:".length)(mode)
		const zero = Str.repeat(64)("0")
		for (const input of inputs) {
			const root = text(field(field(input, "description"), "root"))
			const reportText = `{"admin":${jsonString(zero)},"bundle":${jsonString(zero)},"clients":[],"documents":[],"engine":${jsonString(engineId)},"format":"grizzle.build","modules":[],"publications":{"kind":"none"},"root":${jsonString(root)},"version":1}\n`
			reports.push(
				`{"name":"build.json","root":${jsonString(root)},"text":${jsonString(reportText)}}`
			)
		}
	} else if (mode === "build-report-malformed") {
		for (const input of inputs) {
			const root = text(field(field(input, "description"), "root"))
			reports.push(`{"name":"build.json","root":${jsonString(root)},"text":"{bad"}`)
		}
	}
	return line(
		`{"admin":[${Arr.join(admin, ",")}],"clients":[${Arr.join(clients, ",")}],"documents":[${Arr.join(documents, ",")}],"kind":"generated","modules":[${Arr.join(modules, ",")}],"publications":[${Arr.join(publications, ",")}],"reports":[${Arr.join(reports, ",")}]}`
	)
}

const writeLargeAnswer = (): void => {
	const chunkPayload = Str.repeat(20_000)("x")
	const fullPayload = Str.repeat(15)(chunkPayload)
	const answer = line(
		`{"admin":[],"clients":[],"documents":[],"kind":"generated","modules":[{"dts":"export {}\\n","js":${jsonString(fullPayload)},"module":"large.schema.ts"}],"publications":[],"reports":[]}`
	)
	const step = 16_384
	for (let i = 0; i < answer.length; i += step) {
		process.stdout.write(Str.slice(i, i + step)(answer))
	}
}

const handleMainLine = (
	request: string,
	mode: string,
	markerFile: string,
	releaseFile: string,
	stdinClosed: Deferred.Deferred<void>
): void => {
	switch (mode) {
		case "spawn-exit-70":
			process.stdout.write(answerTo(request, "generate"))
			process.stderr.write("exit-70-stderr\n")
			process.exit(70)
		case "spawn-empty":
			process.exit(0)
		case "spawn-no-newline":
			process.stdout.write(Str.trimEnd(answerTo(request, "generate")))
			process.exit(0)
		case "spawn-two-lines":
			process.stdout.write(answerTo(request, "generate"))
			process.stdout.write(answerTo(request, "generate"))
			process.exit(0)
		case "spawn-trailing-blank":
			process.stdout.write(`${answerTo(request, "generate")}\n`)
			process.exit(0)
		case "spawn-malformed":
			process.stdout.write('{"not":"an answer"}\n')
			process.exit(0)
		case "spawn-check-env": {
			const env: unknown = Reflect.get(process, "env")
			const keys = Predicate.isObject(env) ? Rec.keys({ ...env }) : []
			if (keys.length > 0) {
				process.stderr.write(`unexpected env: ${Arr.join(keys, ",")}\n`)
				process.exit(71)
			}
			process.stdout.write(answerTo(request, "generate"))
			return
		}
		case "resident-large":
			writeLargeAnswer()
			return
		case "resident-hang-on-marker":
			if (Str.includes("HANG_MARKER")(request)) {
				if (markerFile !== "") {
					ManagedRuntime.make(NodeServices.layer).runFork(
						FileSystem.FileSystem.pipe(
							Effect.flatMap((fs) => fs.writeFileString(markerFile, "hanging\n")),
							Effect.ignore
						)
					)
				}
				return
			}
			process.stdout.write(answerTo(request, "generate"))
			return
		case "resident-hold-until-release":
			if (Str.includes("HOLD_MARKER")(request)) {
				ManagedRuntime.make(NodeServices.layer).runFork(
					Effect.gen(function* () {
						const fs = yield* FileSystem.FileSystem
						yield* fs.writeFileString(markerFile, "holding\n")
						yield* waitForFileOrStdinEnd(releaseFile, stdinClosed, () => {
							process.stdout.write(answerTo(request, "generate"))
						})
					}).pipe(Effect.ignore)
				)
				return
			}
			process.stdout.write(answerTo(request, "generate"))
			return
		case "resident-crash-on-marker":
			if (Str.includes("CRASH_BEFORE_REOPEN")(request)) {
				process.stderr.write("STDERR_MARKER_BEFORE_REOPEN\n")
				process.exit(42)
			}
			if (Str.includes("CRASH_AFTER_REOPEN")(request)) {
				process.stderr.write("STDERR_MARKER_AFTER_REOPEN\n")
				process.exit(43)
			}
			if (Str.includes("CRASH_MARKER")(request)) {
				process.stderr.write("resident-crash-stderr\n")
				process.exit(42)
			}
			process.stdout.write(answerTo(request, "generate"))
			return
		case "resident-empty-line-on-marker":
			if (Str.includes("EMPTY_LINE_MARKER")(request)) {
				process.stdout.write("\n")
				return
			}
			process.stdout.write(answerTo(request, "generate"))
			return
		case "resident-extra-line-on-marker":
			if (Str.includes("EXTRA_LINE_MARKER")(request)) {
				const one = answerTo(request, "generate")
				process.stdout.write(`${one}${one}`)
				return
			}
			process.stdout.write(answerTo(request, "generate"))
			return
		case "resident-exit-70-on-eof":
			process.stdout.write(answerTo(request, "generate"))
			return
		case "resident-answer-then-exit-3":
			process.stdout.write(answerTo(request, "generate"))
			if (markerFile !== "") {
				ManagedRuntime.make(NodeServices.layer).runFork(
					waitForFileOrStdinEnd(markerFile, stdinClosed, () => {
						process.stderr.write("idle-exit-3-stderr\n")
						process.exit(3)
					})
				)
			}
			return
		case "resident-answer-then-late-line":
			process.stdout.write(answerTo(request, "generate"))
			if (markerFile !== "") {
				ManagedRuntime.make(NodeServices.layer).runFork(
					waitForFileOrStdinEnd(markerFile, stdinClosed, () => {
						process.stderr.write("late-line-stderr\n")
						process.stdout.write(answerTo(request, "generate"))
					})
				)
			}
			return
		default:
			process.stdout.write(answerTo(request, mode))
	}
}

if (import.meta.main) {
	const mode = process.argv[2] ?? "generate"
	const markerFile = process.argv[3] ?? ""
	const releaseFile = process.argv[4] ?? ""
	const stdinClosed = Deferred.makeUnsafe<void>()
	let pendingChunks: Array<string> = []
	process.stdin.setEncoding("utf8")
	process.stdin.on("data", (chunk: string) => {
		const parts = Str.split("\n")(chunk)
		if (parts.length === 1) {
			pendingChunks.push(chunk)
			return
		}
		const [firstPart, ...restParts] = parts
		const trailingPart = Arr.lastNonEmpty(parts)
		const middleParts = Arr.dropRight(restParts, 1)
		const firstLine =
			pendingChunks.length === 0 ? firstPart : `${Arr.join(pendingChunks, "")}${firstPart}`
		pendingChunks = trailingPart === "" ? [] : [trailingPart]
		for (const request of [firstLine, ...middleParts]) {
			if (request !== "") {
				handleMainLine(request, mode, markerFile, releaseFile, stdinClosed)
			}
		}
	})
	process.stdin.on("end", () => {
		if (pendingChunks.length > 0) {
			const trailing = Arr.join(pendingChunks, "")
			pendingChunks = []
			if (trailing !== "") {
				handleMainLine(trailing, mode, markerFile, releaseFile, stdinClosed)
			}
		}
		Deferred.doneUnsafe(stdinClosed, Effect.void)
		if (mode === "resident-exit-70-on-eof") {
			process.stderr.write("eof-flush-fault\n")
			process.exit(70)
		}
	})
	process.stdin.on("close", () => {
		Deferred.doneUnsafe(stdinClosed, Effect.void)
	})
}
