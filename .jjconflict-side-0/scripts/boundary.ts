/**
 * The generated module's boundary, checked as a customer meets it: `node scripts/boundary.ts <work-dir>`.
 *
 * 1. Packs the published packages (scripts/pack.ts) and installs them by their tarballs alone into an empty project in a
 *    fresh temporary directory no ancestor of which holds node_modules: no workspace, no path alias, no source of this
 *    repository and no ancestor's package on its module path. Node's loader must resolve every package the generated
 *    module imports to packed JavaScript inside the consumer.
 * 2. Type-checks the real emitters' module (compiler/lower/test/golden/boundary, printed by grizzle-lower-fixtures from
 *    Emit.Js and Emit.Dts) against the packed declarations, twice: the TypeScript consumer's `.g.ts` under
 *    isolatedDeclarations, whose declaration emit must be the `.g.d.ts` and whose types stripped must be the `.g.js`,
 *    token for token, so the pair a customer loads is one module; and the JavaScript consumer's `.g.d.ts`, reached as
 *    the `.g.js`'s declarations. Each check refuses any file it read from outside the consumer but tsc's own libs.
 * 3. Runs scripts/boundary/surface.mjs (every surface entry, Emit.Runtime's allMembers, a function of its arity on the
 *    packed runtime's loaded JavaScript) and scripts/boundary/consumer.mjs (each case's codecs: limits, field
 *    positions, invalid text, sums, keys, refusals, claims) under the toolchain's hardened Node flags.
 *    The frozen host interface (compiler/lower/test/golden/host/transport.g.d.ts: pg transport and Effect, what every
 *    generated login module consumes) type-checks there too, against the Effect the app installs.
 * 4. The dependency closure (CUTOVER-3 T2): a second empty project that never held a grizzle package runs consumer.mjs
 *    and both type checks again; they must hold, so a deployed app needs no grizzle package. Red until the erasure
 *    lands.
 *
 * Prints one line a check and exits non-zero on the first failure, naming it.
 */
import { execFileSync } from "node:child_process"
import {
	copyFileSync,
	existsSync,
	mkdirSync,
	mkdtempDisposableSync,
	readdirSync,
	readFileSync,
	realpathSync,
	rmSync,
	writeFileSync
} from "node:fs"
import { stripTypeScriptTypes } from "node:module"
import { tmpdir } from "node:os"
import { basename, dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import { jsonText } from "@bjornpagen/grizzle-text/utf8"
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import { jsonText } from "@bjornpagen/grizzle-text/utf8"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import { jsonText } from "@bjornpagen/grizzle-text/utf8"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import { jsonText } from "@bjornpagen/grizzle-text/utf8"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import { HARDENED_FLAGS } from "@bjornpagen/testing/runner"

const [workArg] = process.argv.slice(2)
if (workArg === undefined) {
	process.stderr.write("usage: node scripts/boundary.ts <work-dir>\n")
	process.exit(64)
}
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const work = resolve(workArg)
const golden = join(root, "compiler/lower/test/golden/boundary")
const version = "0.0.0-boundary"
const report = (line: string): void => {
	process.stdout.write(`boundary: ${line}\n`)
}
/**
 * The environment every child runs with: the caller's, less whatever could make Node, tsc or pnpm resolve a package from
 * outside the consumer (NODE_OPTIONS' preloaded hooks and conditions, NODE_PATH's folders, npm and pnpm configuration that
 * hoists or relocates packages).
 */
const childEnv: NodeJS.ProcessEnv = Object.fromEntries(
	Object.entries(process.env).filter(
		([key]) =>
			key !== "NODE_OPTIONS" &&
			key !== "NODE_PATH" &&
			!key.toLowerCase().startsWith("npm_config_") &&
			!key.toLowerCase().startsWith("pnpm_")
	)
)
const run = (command: string, args: ReadonlyArray<string>, cwd: string): string =>
	execFileSync(command, args, {
		cwd,
		env: childEnv,
		encoding: "utf8",
		stdio: ["ignore", "pipe", "inherit"]
	})

rmSync(work, { recursive: true, force: true })

/**
 * A fresh project directory outside every directory an ancestor search could reach a package from: Node and tsc search
 * ancestors' node_modules, so a consumer inside the checkout (or under any directory holding node_modules) would
 * silently resolve the workspace's own packages, or another installation's, wherever its own lack one. Refused when any
 * ancestor holds node_modules (set TMPDIR elsewhere); removed when the check ends.
 */
const isolatedDir = (
	prefix: string
): { readonly path: string; readonly [Symbol.dispose]: () => void } => {
	const made = mkdtempDisposableSync(join(tmpdir(), prefix))
	const path = realpathSync(made.path)
	for (let dir = dirname(path); ; dir = dirname(dir)) {
		if (existsSync(join(dir, "node_modules"))) {
			made.remove()
			throw new Error(`boundary: set TMPDIR outside ${dir} to isolate the consumer`)
		}
		if (dirname(dir) === dir) {
			return { path, [Symbol.dispose]: () => made.remove() }
		}
	}
}
/**
 * A project's pnpm settings: each package beside only what its manifest declares, nothing hoisted, so a package
 * that imports what its manifest does not declare fails to resolve, whatever the user's or the machine's configuration.
 */
const isolatedSettings =
	"nodeLinker: isolated\nhoist: false\nshamefullyHoist: false\npublicHoistPattern: []\n"
/**
 * The resolve hook every run of the consumer's modules loads first (`--import ./isolated.mjs`): each module Node resolves,
 * statically, dynamically or by require, is a builtin, one of the consumer's own files, or a file under its node_modules
 * that is no TypeScript source, so no module of the run is read from the repository, an ancestor or another installation.
 */
const isolatedHook = `import { realpathSync } from "node:fs"
import { registerHooks } from "node:module"
import { fileURLToPath } from "node:url"
const dir = realpathSync(fileURLToPath(new URL(".", import.meta.url)))
const own = new Set(["isolated.mjs", "consumer.mjs", "surface.mjs", "surface.json", "js/boundary.schema.g.js"].map((f) => dir + "/" + f))
registerHooks({
	resolve(specifier, context, next) {
		const result = next(specifier, context)
		if (result.url.startsWith("node:")) return result
		const file = realpathSync(fileURLToPath(result.url))
		const packed = file.startsWith(dir + "/node_modules/") && !file.endsWith(".ts") && !file.endsWith(".mts") && !file.endsWith(".cts")
		if (!own.has(file) && !packed) throw new Error("isolated: " + specifier + " resolved to " + file + ", outside the consumer's packed packages")
		return result
	}
})
`
/** Runs one of the consumer's modules under the toolchain's hardened flags, every module it resolves held inside it. */
const runIsolated = (module: string, dir: string): string =>
	run(process.execPath, [...HARDENED_FLAGS, "--import", "./isolated.mjs", module], dir)

using scratch = isolatedDir("grizzle-boundary-")
const consumer = scratch.path
writeFileSync(join(consumer, "isolated.mjs"), isolatedHook)
mkdirSync(join(consumer, "ts"), { recursive: true })
mkdirSync(join(consumer, "js"), { recursive: true })

const tarballs = run(
	process.execPath,
	[join(root, "scripts/pack.ts"), join(work, "pack"), version],
	root
)
	.trim()
	.split("\n")
const tarballOf = (name: string): string => {
	const file = tarballs.find((t) => t.endsWith(`/${name}-${version}.tgz`))
	if (file === undefined) {
		throw new Error(`boundary: no tarball for ${name}`)
	}
	return `file:${file}`
}
/** A tarball's package name: `bjornpagen-grizzle-run-<version>.tgz` is `@bjornpagen/grizzle-run`. */
const packageOf = (tarball: string): string => {
	const file = basename(tarball)
	const suffix = `-${version}.tgz`
	if (!file.startsWith("bjornpagen-") || !file.endsWith(suffix)) {
		throw new Error(`boundary: ${file} is no packed @bjornpagen package at ${version}`)
	}
	return `@bjornpagen/${file.slice("bjornpagen-".length, -suffix.length)}`
}
report(`packed ${tarballs.length} packages`)

/** A JSON text's value, of no type until a reader narrows it. */
const parsed = (text: string): unknown => JSON.parse(text)

/** The version this repository installs of a package the consumer needs beside the packed ones. */
const installed = (name: string): string => {
	const manifest = parsed(readFileSync(join(root, "node_modules", name, "package.json"), "utf8"))
	const version =
		typeof manifest === "object" && manifest !== null && "version" in manifest
			? manifest.version
			: undefined
	if (typeof version !== "string") {
		throw new Error(`boundary: ${name}'s installed manifest states no version`)
	}
	return version
}
writeFileSync(
	join(consumer, "package.json"),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	JSON.stringify({
=======
	jsonText({
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	jsonText({
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	jsonText({
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	jsonText({
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		name: "boundary-consumer",
		private: true,
		type: "module",
		dependencies: {
			"@bjornpagen/grizzle": tarballOf("bjornpagen-grizzle"),
			effect: installed("effect"),
			pg: installed("pg"),
			"@types/node": installed("@types/node")
		}
	})
)
writeFileSync(
	join(consumer, "pnpm-workspace.yaml"),
	`${isolatedSettings}overrides:\n${tarballs
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
		.map((t) => `  ${JSON.stringify(packageOf(t))}: ${JSON.stringify(`file:${t}`)}\n`)
=======
		.map((t) => `  ${jsonText(packageOf(t))}: ${jsonText(`file:${t}`)}\n`)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
		.map((t) => `  ${jsonText(packageOf(t))}: ${jsonText(`file:${t}`)}\n`)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
		.map((t) => `  ${jsonText(packageOf(t))}: ${jsonText(`file:${t}`)}\n`)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
		.map((t) => `  ${jsonText(packageOf(t))}: ${jsonText(`file:${t}`)}\n`)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		.join("")}`
)
run("pnpm", ["install", "--prefer-offline"], consumer)
const strays = readdirSync(join(consumer, "node_modules/.pnpm")).filter(
	(entry) =>
		entry.startsWith("@bjornpagen+") &&
		!tarballs.some((t) => entry.includes(`@file+`) && entry.includes(basename(t)))
)
if (strays.length > 0) {
	throw new Error(
		`boundary: the consumer installed a @bjornpagen package not packed here: ${strays.join(", ")}`
	)
}
report("installed the packed packages into an empty project")

copyFileSync(join(golden, "boundary.schema.g.ts"), join(consumer, "ts/boundary.schema.g.ts"))
copyFileSync(join(golden, "boundary.schema.g.js"), join(consumer, "js/boundary.schema.g.js"))
copyFileSync(join(golden, "boundary.schema.g.d.ts"), join(consumer, "js/boundary.schema.g.d.ts"))
copyFileSync(join(golden, "surface.json"), join(consumer, "surface.json"))
copyFileSync(
	join(root, "compiler/lower/test/golden/host/transport.g.d.ts"),
	join(consumer, "ts/transport.g.d.ts")
)
copyFileSync(join(root, "scripts/boundary/consumer.mjs"), join(consumer, "consumer.mjs"))
copyFileSync(join(root, "scripts/boundary/surface.mjs"), join(consumer, "surface.mjs"))
writeFileSync(
	join(consumer, "tsconfig.json"),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	JSON.stringify({
=======
	jsonText({
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	jsonText({
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	jsonText({
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	jsonText({
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		compilerOptions: {
			target: "esnext",
			lib: ["esnext"],
			module: "nodenext",
			moduleResolution: "nodenext",
			types: ["node"],
			strict: true,
			skipLibCheck: false,
			exactOptionalPropertyTypes: true,
			noUncheckedIndexedAccess: true,
			noUnusedLocals: true,
			noUnusedParameters: true,
			isolatedDeclarations: true,
			erasableSyntaxOnly: true,
			verbatimModuleSyntax: true,
			declaration: true,
			emitDeclarationOnly: true,
			rootDir: "ts",
			outDir: "out"
		},
		files: ["ts/boundary.schema.g.ts", "ts/transport.g.d.ts"]
	})
)
/**
 * Type-checks a project of the consumer's, which must read each of `read`, refusing any file it read from outside the
 * consumer but tsc's own lib declarations, and any TypeScript source under its node_modules: a module that resolved to
 * this repository's sources, an ancestor's or another installation's, or a package's sources instead of its packed
 * declarations, is a shortcut no customer has.
 */
const typeChecked = (project: string, dir: string, read: ReadonlyArray<string>): void => {
	const listed = run(join(root, "node_modules/.bin/tsc"), ["-p", project, "--listFiles"], dir)
		.trim()
		.split("\n")
		.map((file) => realpathSync(file))
	const es5 = listed.find((file) => basename(file) === "lib.es5.d.ts")
	if (es5 === undefined) {
		throw new Error(`boundary: ${project} read no lib.es5.d.ts, so tsc's lib directory is unknown`)
	}
	const declaration = (file: string): boolean =>
		file.endsWith(".d.ts") || file.endsWith(".d.mts") || file.endsWith(".d.cts")
	const shortcut = listed.find((file) =>
		file.startsWith(`${dir}/`)
			? file.startsWith(`${dir}/node_modules/`) && !declaration(file)
			: dirname(file) !== dirname(es5) ||
				!basename(file).startsWith("lib.") ||
				!file.endsWith(".d.ts")
	)
	if (shortcut !== undefined) {
		throw new Error(
			`boundary: ${project} read ${shortcut}, no packed declaration of the consumer's`
		)
	}
	const unread = read.filter((file) => !listed.includes(join(dir, file)))
	if (unread.length > 0) {
		throw new Error(`boundary: ${project} never read ${unread.join(", ")}`)
	}
}

typeChecked("tsconfig.json", consumer, ["ts/boundary.schema.g.ts", "ts/transport.g.d.ts"])
report("the generated .g.ts type-checks against the packed declarations")

/**
 * The JavaScript consumer's reader: the `.g.js` imported as a value by a TypeScript module that re-exports every export,
 * so tsc resolves the module to the declarations a JavaScript app ships with, checks them against the packed
 * declarations, and writes each export's type into the reader's own declarations, naming it from the consumer.
 */
const jsReader =
	'import * as m from "./boundary.schema.g.js";\nexport const moduleExports = { ...m };\n'
writeFileSync(join(consumer, "js/reader.ts"), jsReader)
writeFileSync(
	join(consumer, "tsconfig.js.json"),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	JSON.stringify({
=======
	jsonText({
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	jsonText({
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	jsonText({
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	jsonText({
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		extends: "./tsconfig.json",
		compilerOptions: { rootDir: "js", outDir: "out-js", isolatedDeclarations: false },
		files: ["js/reader.ts"]
	})
)
typeChecked("tsconfig.js.json", consumer, ["js/reader.ts", "js/boundary.schema.g.d.ts"])
report("the .g.js's .g.d.ts type-checks against the packed declarations")

/** Whether a character continues an identifier, a keyword or a number. */
const wordChar = (c: string): boolean =>
	c === "_" ||
	c === "$" ||
	(c >= "0" && c <= "9") ||
	(c >= "a" && c <= "z") ||
	(c >= "A" && c <= "Z") ||
	c > "\u007f"
/** Where a quoted literal opening at `start` ends, just past its closing quote; a literal left open is refused. */
const literalEnd = (text: string, start: number): number => {
	const quote = text.charAt(start)
	for (let at = start + 1; at < text.length; at += 1) {
		const c = text.charAt(at)
		if (c === "\\") {
			at += 1
		} else if (c === quote) {
			return at + 1
		} else if (c === "\n") {
			break
		}
	}
	throw new Error(`boundary: a literal opened at ${start} is never closed`)
}
/** A comment's text, refused when it is a directive that changes what tsc checks. */
const comment = (text: string): void => {
	if (text.includes("@ts-")) {
		throw new Error(`boundary: a generated module holds a checker directive: ${text}`)
	}
}
/**
 * A module's tokens as a lexer reads them: each identifier, keyword or number whole, each literal verbatim (its
 * spaces and semicolons kept), each other character alone; white space, comments and the statement-ending semicolons
 * automatic semicolon insertion makes optional dropped, and `import type *` read as `import *`. A template literal is
 * refused (no generated module prints one), as is a checker directive in a comment.
 */
const tokens = (text: string): ReadonlyArray<string> => {
	const read: Array<string> = []
	let at = 0
	while (at < text.length) {
		const c = text.charAt(at)
		if (c.trim() === "" || c === ";") {
			at += 1
		} else if (text.startsWith("//", at)) {
			const end = text.indexOf("\n", at)
			const close = end === -1 ? text.length : end
			comment(text.slice(at, close))
			at = close
		} else if (text.startsWith("/*", at)) {
			const end = text.indexOf("*/", at + 2)
			if (end === -1) {
				throw new Error(`boundary: a comment opened at ${at} is never closed`)
			}
			comment(text.slice(at, end + 2))
			at = end + 2
		} else if (c === "`") {
			throw new Error(`boundary: a template literal at ${at}, which no generated module prints`)
		} else if (c === '"' || c === "'") {
			const end = literalEnd(text, at)
			read.push(text.slice(at, end))
			at = end
		} else if (wordChar(c)) {
			let end = at + 1
			while (end < text.length && wordChar(text.charAt(end))) {
				end += 1
			}
			read.push(text.slice(at, end))
			at = end
		} else {
			read.push(c)
			at += 1
		}
	}
	return read.filter(
		(token, index) => !(token === "type" && read[index - 1] === "import" && read[index + 1] === "*")
	)
}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
/** A module's token as a refusal names it: its literal, or the module's end where the module holds no token there. */
const tokenText = (token: string | undefined): string =>
	token === undefined ? "the module's end" : jsonText(token)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
/** A module's token as a refusal names it: its literal, or the module's end where the module holds no token there. */
const tokenText = (token: string | undefined): string =>
	token === undefined ? "the module's end" : jsonText(token)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
/** A module's token as a refusal names it: its literal, or the module's end where the module holds no token there. */
const tokenText = (token: string | undefined): string =>
	token === undefined ? "the module's end" : jsonText(token)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
/** A module's token as a refusal names it: its literal, or the module's end where the module holds no token there. */
const tokenText = (token: string | undefined): string =>
	token === undefined ? "the module's end" : jsonText(token)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** Refuses two modules whose tokens differ, naming the first token where they part. */
const sameModule = (what: string, got: string, want: string): void => {
	const gotTokens = tokens(got)
	const wantTokens = tokens(want)
	const length = Math.max(gotTokens.length, wantTokens.length)
	for (let index = 0; index < length; index += 1) {
		if (gotTokens[index] !== wantTokens[index]) {
			throw new Error(
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
				`boundary: ${what} differs at token ${index}: ${JSON.stringify(gotTokens[index])} against ${JSON.stringify(wantTokens[index])}`
=======
				`boundary: ${what} differs at token ${index}: ${tokenText(gotTokens[index])} against ${tokenText(wantTokens[index])}`
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
				`boundary: ${what} differs at token ${index}: ${tokenText(gotTokens[index])} against ${tokenText(wantTokens[index])}`
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
				`boundary: ${what} differs at token ${index}: ${tokenText(gotTokens[index])} against ${tokenText(wantTokens[index])}`
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
				`boundary: ${what} differs at token ${index}: ${tokenText(gotTokens[index])} against ${tokenText(wantTokens[index])}`
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			)
		}
	}
	report(`${what} agrees`)
}
sameModule(
	"tsc's declarations of the .g.ts and the .g.d.ts",
	readFileSync(join(consumer, "out/boundary.schema.g.d.ts"), "utf8"),
	readFileSync(join(golden, "boundary.schema.g.d.ts"), "utf8")
)
sameModule(
	"the .g.ts with its types stripped and the .g.js",
	stripTypeScriptTypes(readFileSync(join(golden, "boundary.schema.g.ts"), "utf8"), {
		mode: "strip"
	}),
	readFileSync(join(golden, "boundary.schema.g.js"), "utf8")
)

process.stdout.write(runIsolated("surface.mjs", consumer))
process.stdout.write(runIsolated("consumer.mjs", consumer))
report("the consumer's run holds, every module it loads the consumer's own or packed JavaScript")

/**
 * The erased consumer: a second empty project that never held a grizzle package, its dependencies only what an app
 * supplies (Effect, pg, Node's types), the same generated module and cases copied in. Its run and its type check must
 * hold there, so nothing of grizzle's is reachable however a package manager hoists or links what it once installed.
 */
using erasedScratch = isolatedDir("grizzle-boundary-erased-")
const erased = erasedScratch.path
mkdirSync(join(erased, "ts"), { recursive: true })
mkdirSync(join(erased, "js"), { recursive: true })
writeFileSync(
	join(erased, "package.json"),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	JSON.stringify({
=======
	jsonText({
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	jsonText({
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	jsonText({
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	jsonText({
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		name: "boundary-erased",
		private: true,
		type: "module",
		dependencies: {
			effect: installed("effect"),
			pg: installed("pg"),
			"@types/node": installed("@types/node")
		}
	})
)
writeFileSync(join(erased, "pnpm-workspace.yaml"), isolatedSettings)
run("pnpm", ["install", "--prefer-offline"], erased)
for (const file of [
	"ts/boundary.schema.g.ts",
	"ts/transport.g.d.ts",
	"js/boundary.schema.g.js",
	"js/boundary.schema.g.d.ts",
	"js/reader.ts",
	"isolated.mjs",
	"consumer.mjs",
	"tsconfig.json",
	"tsconfig.js.json"
]) {
	copyFileSync(join(consumer, file), join(erased, file))
}
report(
	"installed an empty project of Effect, pg and Node's types alone, the generated module beside it"
)
process.stdout.write(runIsolated("consumer.mjs", erased))
typeChecked("tsconfig.json", erased, ["ts/boundary.schema.g.ts", "ts/transport.g.d.ts"])
typeChecked("tsconfig.js.json", erased, ["js/reader.ts", "js/boundary.schema.g.d.ts"])
report("the erased run and type checks hold: the generated module needs no grizzle package")
