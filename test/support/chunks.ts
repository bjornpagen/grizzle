/**
 * The chunks as a generated module carries them: every chunk's JavaScript text (scripts/gen/chunks.ts, the text
 * Grizzle.Emit.ChunkText holds, which test/unit/dev/chunk-text.test.ts keeps equal) declared in one module that exports
 * them all, imported from its text. A property over these functions tests what a `.g.js` runs, not the TypeScript
 * source beside it.
 */
import { readChunks } from "#scripts/gen/chunks.ts"

const chunks = readChunks()
const moduleText = `${chunks.map((c) => c.js).join("\n")}\nexport { ${chunks.map((c) => c.name).join(", ")} }\n`
const loaded: unknown = await import(
	`data:text/javascript;base64,${Buffer.from(moduleText).toString("base64")}`
)

/** Calls chunk `name` of the emitted module with `args`: what the module's own call of it answers, or throws. */
export const callEmitted = (name: string, args: ReadonlyArray<unknown>): unknown => {
	const fn: unknown =
		loaded !== null && typeof loaded === "object" ? Reflect.get(loaded, name) : undefined
	if (typeof fn !== "function") {
		throw new Error(`the emitted chunks hold no function ${name}`)
	}
	return Reflect.apply(fn, undefined, args)
}

/** A bigint the emitted chunk answered, else a failure naming the chunk. */
export const bigintOf = (name: string, value: unknown): bigint => {
	if (typeof value !== "bigint") {
		throw new Error(`${name} answered no bigint`)
	}
	return value
}

/** A string the emitted chunk answered, else a failure naming the chunk. */
export const stringOf = (name: string, value: unknown): string => {
	if (typeof value !== "string") {
		throw new Error(`${name} answered no string`)
	}
	return value
}

/** The emitted timestamp chunks, in the shape NEXT-RUN's PG19 vector checker (test/support/wire-vectors.ts) takes. */
export const emittedTimestamps = {
	readTimestamp: (cell: string): bigint =>
		bigintOf("readTimestamp", callEmitted("readTimestamp", [cell])),
	writeTimestamp: (micros: bigint): string =>
		stringOf("writeTimestamp", callEmitted("writeTimestamp", [micros])),
	jsonTimestamp: (micros: bigint): string =>
		stringOf("jsonTimestamp", callEmitted("jsonTimestamp", [micros])),
	readJsonTimestamp: (text: string): bigint =>
		bigintOf("readJsonTimestamp", callEmitted("readJsonTimestamp", [text])),
	/** The key text of a row of `attempts(item text, at timestamptz, PRIMARY KEY (item, at))`, as an emitted watch prints it. */
	keyOfCells: (cells: ReadonlyArray<string>): string =>
		stringOf(
			"compositeLiteral",
			callEmitted("compositeLiteral", [
				[
					cells[0] ?? "",
					stringOf(
						"writeTimestamp",
						callEmitted("writeTimestamp", [emittedTimestamps.readTimestamp(cells[1] ?? "")])
					)
				]
			])
		)
}
