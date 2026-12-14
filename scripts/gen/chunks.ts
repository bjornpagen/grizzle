/**
 * The leaf chunks a generated module carries (compiler/lower/chunks/*.ts), as Idris: writes
 * compiler/ir/src/Grizzle/Emit/ChunkText.idr, each chunk's TypeScript text (for a `.ts` module), its JavaScript text
 * (types erased, for a `.g.js`), the chunks it imports (its dependencies), the names it imports from "effect", its
 * arity (its function's `length`) and a proof that the arity agrees with its constructor's index in
 * Grizzle.Emit.Runtime's `Chunk`. The .ts files are the one source; test/unit/dev/chunk-text.test.ts fails when the
 * Idris differs from what this script writes from them.
 *
 * A chunk file is ASCII, exports exactly one function, `export const <name> = ...`, from a file named for it in kebab
 * case, declares nothing else at its top level (so no private name of one chunk can meet another's or a generated
 * module's), and imports only other chunks (by `import { name } from "./name.ts"`) and names of "effect".
 *
 * Run: node scripts/gen/chunks.ts.
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs"
import { stripTypeScriptTypes } from "node:module"
import { join } from "node:path"

export const chunksDir = join(import.meta.dirname, "../../compiler/lower/chunks")
export const chunkTextPath = join(
	import.meta.dirname,
	"../../compiler/ir/src/Grizzle/Emit/ChunkText.idr"
)

/** One chunk file, read. */
export interface Chunk {
	readonly name: string
	readonly constructor: string
	readonly ts: string
	readonly js: string
	readonly needs: ReadonlyArray<string>
	readonly effect: ReadonlyArray<{ readonly isType: boolean; readonly name: string }>
	readonly arity: number
}

const kebab = (name: string): string => name.replaceAll(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)

/**
 * Erases a chunk's types: node's stripTypeScriptTypes blanks every type with spaces, in place; each blanked run is
 * then cut, with the original spaces between two blanked characters (a type's own), so `(a: T): U =>` reads
 * `(a) =>`.
 */
export const eraseTypes = (ts: string): string => {
	const stripped = stripTypeScriptTypes(ts)
	const erased = Array.from(ts, (ch, i) => ch !== stripped[i] && stripped[i] === " ")
	const isSpace = (ch: string): boolean => ch === " " || ch === "\t"
	const neighbour = (i: number, direction: number): boolean => {
		let j = i + direction
		while (j >= 0 && j < ts.length && isSpace(ts.charAt(j))) {
			j += direction
		}
		return j >= 0 && j < ts.length && (erased[j] ?? false)
	}
	let out = ""
	for (let i = 0; i < ts.length; i++) {
		const ch = ts.charAt(i)
		const cut = (erased[i] ?? false) || (isSpace(ch) && neighbour(i, -1) && neighbour(i, 1))
		if (!cut) {
			out += stripped.charAt(i)
		}
	}
	return out
}

const importLine = /^import (type )?\{ ([^}]*) \} from "([^"]+)"$/

/** One chunk file read: its imports, its one export, its texts. */
export const readChunk = (file: string): Chunk => {
	const source = readFileSync(join(chunksDir, file), "utf8")
	if (!/^[\t\n\r -~]*$/.test(source)) {
		throw new Error(`${file}: a chunk is ASCII`)
	}
	const lines = source.split("\n")
	const needs: Array<string> = []
	const effect: Array<{ readonly isType: boolean; readonly name: string }> = []
	const body: Array<string> = []
	for (const line of lines) {
		const imported = importLine.exec(line)
		if (imported === null) {
			if (line.startsWith("import ")) {
				throw new Error(
					`${file}: an import is one line, of names of a chunk or of "effect": ${line}`
				)
			}
			body.push(line)
			continue
		}
		const [, typeOnly = "", names = "", from = ""] = imported
		const listed = names.split(",").map((n) => n.trim())
		if (from === "effect") {
			for (const n of listed) {
				const isType = typeOnly !== "" || n.startsWith("type ")
				effect.push({ isType, name: isType ? n.replace(/^type /, "") : n })
			}
		} else {
			const [only] = listed
			if (listed.length !== 1 || only === undefined || from !== `./${kebab(only)}.ts`) {
				throw new Error(`${file}: a chunk imports one chunk by its own file: ${line}`)
			}
			needs.push(only)
		}
	}
	const text = body.join("\n").trim()
	const exported = /^(?:\/\*\*[\s\S]*?\*\/\n)?export const ([A-Za-z0-9]+) = /.exec(text)
	const name = exported?.[1] ?? ""
	if (name === "" || `${kebab(name)}.ts` !== file) {
		throw new Error(`${file}: a chunk exports one const named for its file, after its doc comment`)
	}
	const tsText = `${text.replace(`export const ${name} = `, `const ${name} = `)}\n`
	if (
		/^(?:export |const |let |var |function |class |type |interface )/m.test(
			tsText.slice(tsText.indexOf(`const ${name} = `) + 1)
		)
	) {
		throw new Error(`${file}: a chunk declares nothing at its top level beside its export`)
	}
	const js = eraseTypes(tsText)
	// The function's arity, from the erased text itself: a chunk declares nothing else at its top level, so its other
	// chunks are named only inside its body and need not exist to read its `length`.
	const arity: unknown = new Function(`${js}\nreturn ${name}.length`)()
	if (typeof arity !== "number") {
		throw new Error(`${file}: ${name} is no function`)
	}
	return {
		name,
		constructor: name.charAt(0).toUpperCase() + name.slice(1),
		ts: tsText,
		js,
		needs,
		effect,
		arity
	}
}

/** Every chunk, in file order. */
export const readChunks = (): ReadonlyArray<Chunk> =>
	readdirSync(chunksDir)
		.filter((f) => f.endsWith(".ts"))
		.sort()
		.map(readChunk)

/** Whether ChunkText.idr is what the chunk files generate. */
export const chunkTextIsFresh = (): boolean =>
	readFileSync(chunkTextPath, "utf8") === chunkTextOf(readChunks())

/** An Idris string literal of ASCII text. */
const idrisString = (text: string): string =>
	`"${text.replaceAll("\\", "\\\\").replaceAll('"', '\\"').replaceAll("\n", "\\n").replaceAll("\t", "\\t")}"`

const clauses = (chunks: ReadonlyArray<Chunk>, fn: string, value: (c: Chunk) => string): string =>
	chunks.map((c) => `${fn} ${c.constructor} = ${value(c)}`).join("\n")

/** The Idris module the chunks are. */
export const chunkTextOf = (
	chunks: ReadonlyArray<Chunk>
): string => `||| GENERATED by scripts/gen/chunks.ts from compiler/lower/chunks/*.ts, the one source; never edited by hand.
||| Each chunk's TypeScript and JavaScript text, the chunks it needs, its imports from "effect", and its arity, proved
||| equal to its constructor's index in Grizzle.Emit.Runtime's Chunk.
module Grizzle.Emit.ChunkText

import Grizzle.Emit.Runtime

%default total

||| A chunk's declaration in a \`.ts\` module.
export
chunkTs : Chunk n -> String
${clauses(chunks, "chunkTs", (c) => idrisString(c.ts))}

||| A chunk's declaration in a \`.g.js\` module: its TypeScript with every type erased.
export
chunkJs : Chunk n -> String
${clauses(chunks, "chunkJs", (c) => idrisString(c.js))}

||| The chunks a chunk calls (its imports).
export
chunkNeeds : Chunk n -> List AnyChunk
${clauses(chunks, "chunkNeeds", (c) => `[${c.needs.map((n) => `MkAnyChunk ${n.charAt(0).toUpperCase()}${n.slice(1)}`).join(", ")}]`)}

||| The names a chunk imports from "effect".
export
chunkEffect : Chunk n -> List EffectName
${clauses(chunks, "chunkEffect", (c) => `[${c.effect.map((e) => `${e.isType ? "EffectType" : "EffectValue"} ${idrisString(e.name)}`).join(", ")}]`)}

||| A chunk's function's \`length\`, as the script read it.
public export
chunkArity : Chunk n -> Nat
${clauses(chunks, "chunkArity", (c) => String(c.arity))}

||| Every chunk's function takes as many arguments as its constructor's index says, so EChunk's Vect is its call.
0 arityAgrees : (c : Chunk n) -> chunkArity c = n
${chunks.map((c) => `arityAgrees ${c.constructor} = Refl`).join("\n")}
`

if (import.meta.main) {
	writeFileSync(chunkTextPath, chunkTextOf(readChunks()))
}
