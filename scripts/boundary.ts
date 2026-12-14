/**
 * The generated module's boundary, checked as a customer meets it: `node scripts/boundary.ts <work-dir>`.
 *
 * 1. Packs the published packages (scripts/pack.ts) and installs them into an empty project by their tarballs alone:
 *    no workspace, no path alias, no source of this repository on its module path.
 * 2. Type-checks the real emitters' module (compiler/lower/test/golden/boundary, printed by grizzle-lower-fixtures from
 *    Emit.Js and Emit.Dts) against the packed declarations: its `.g.ts` under isolatedDeclarations, whose declaration
 *    emit must be the `.g.d.ts` and whose types stripped must be the `.g.js`, token for token, so the pair a customer
 *    loads is one module.
 * 3. Runs scripts/boundary/surface.mjs (every surface entry, Emit.Runtime's allMembers, a function of its arity on the
 *    packed runtime's loaded JavaScript) and scripts/boundary/consumer.mjs (each case's codecs: limits, field
 *    positions, invalid text, sums, keys, refusals, claims) under the toolchain's hardened Node flags.
 * 4. The dependency closure (CUTOVER-3 T2): removes every @bjornpagen package from the consumer's node_modules and
 *    runs consumer.mjs again; it must hold, so a deployed app needs no grizzle package. Red until the erasure lands.
 *
 * Prints one line a check and exits non-zero on the first failure, naming it.
 */
import { execFileSync } from "node:child_process"
import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { stripTypeScriptTypes } from "node:module"
import { dirname, join, resolve } from "node:path"
import { HARDENED_FLAGS } from "@bjornpagen/testing/runner"

const [workArg] = process.argv.slice(2)
if (workArg === undefined) {
	process.stderr.write("usage: node scripts/boundary.ts <work-dir>\n")
	process.exit(64)
}
const root = resolve(dirname(new URL(import.meta.url).pathname), "..")
const work = resolve(workArg)
const golden = join(root, "compiler/lower/test/golden/boundary")
const version = "0.0.0-boundary"
const report = (line: string): void => {
	process.stdout.write(`boundary: ${line}\n`)
}
const run = (command: string, args: ReadonlyArray<string>, cwd: string): string =>
	execFileSync(command, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] })

rmSync(work, { recursive: true, force: true })
const consumer = join(work, "consumer")
mkdirSync(join(consumer, "ts"), { recursive: true })
mkdirSync(join(consumer, "js"), { recursive: true })

const tarballs = run("node", [join(root, "scripts/pack.ts"), join(work, "pack"), version], root)
	.trim()
	.split("\n")
const tarballOf = (name: string): string => {
	const file = tarballs.find((t) => t.endsWith(`/${name}-${version}.tgz`))
	if (file === undefined) {
		throw new Error(`boundary: no tarball for ${name}`)
	}
	return `file:${file}`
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
	JSON.stringify({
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
	`overrides:\n${["text", "schema", "engine", "run", "edge"]
		.map((p) => `  "@bjornpagen/grizzle-${p}": "${tarballOf(`bjornpagen-grizzle-${p}`)}"\n`)
		.join("")}`
)
run("pnpm", ["install", "--prefer-offline"], consumer)
report("installed the packed packages into an empty project")

copyFileSync(join(golden, "boundary.schema.g.ts"), join(consumer, "ts/boundary.schema.g.ts"))
copyFileSync(join(golden, "boundary.schema.g.js"), join(consumer, "js/boundary.schema.g.js"))
copyFileSync(join(golden, "boundary.schema.g.d.ts"), join(consumer, "js/boundary.schema.g.d.ts"))
copyFileSync(join(golden, "surface.json"), join(consumer, "surface.json"))
copyFileSync(join(root, "scripts/boundary/consumer.mjs"), join(consumer, "consumer.mjs"))
copyFileSync(join(root, "scripts/boundary/surface.mjs"), join(consumer, "surface.mjs"))
writeFileSync(
	join(consumer, "tsconfig.json"),
	JSON.stringify({
		compilerOptions: {
			target: "esnext",
			lib: ["esnext"],
			module: "nodenext",
			moduleResolution: "nodenext",
			types: ["node"],
			strict: true,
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
		files: ["ts/boundary.schema.g.ts"]
	})
)
run(join(root, "node_modules/.bin/tsc"), ["-p", "tsconfig.json"], consumer)
report("the generated .g.ts type-checks against the packed declarations")

copyFileSync(join(root, "scripts/boundary/access.ts"), join(consumer, "ts/access.ts"))
writeFileSync(
	join(consumer, "tsconfig.access.json"),
	JSON.stringify({
		compilerOptions: {
			target: "esnext",
			lib: ["esnext"],
			module: "nodenext",
			moduleResolution: "nodenext",
			types: ["node"],
			strict: true,
			exactOptionalPropertyTypes: true,
			noUncheckedIndexedAccess: true,
			allowImportingTsExtensions: true,
			noEmit: true
		},
		files: ["ts/access.ts"]
	})
)
run(join(root, "node_modules/.bin/tsc"), ["-p", "tsconfig.access.json"], consumer)
report("a call by a principal its program does not serve does not type-check (scripts/boundary/access.ts)")

/** A module's tokens: its text with comments, whitespace, semicolons and `import type`'s `type` gone. */
const tokens = (text: string): string =>
	text
		.split("\n")
		.filter((line) => !line.startsWith("//"))
		.join("\n")
		.replaceAll("import type *", "import *")
		.split("")
		.filter((code) => code.trim() !== "" && code !== ";")
		.join("")
const sameModule = (what: string, got: string, want: string): void => {
	if (tokens(got) !== tokens(want)) {
		throw new Error(`boundary: ${what} differs`)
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

process.stdout.write(run("node", [...HARDENED_FLAGS, "surface.mjs"], consumer))
process.stdout.write(run("node", [...HARDENED_FLAGS, "consumer.mjs"], consumer))
report("the consumer's run holds")

rmSync(join(consumer, "node_modules/@bjornpagen"), { recursive: true, force: true })
for (const entry of readdirSync(join(consumer, "node_modules/.pnpm"))) {
	if (entry.startsWith("@bjornpagen+")) {
		rmSync(join(consumer, "node_modules/.pnpm", entry), { recursive: true, force: true })
	}
}
report("removed every @bjornpagen package from the consumer's node_modules")
process.stdout.write(run("node", [...HARDENED_FLAGS, "consumer.mjs"], consumer))
report("the erased run holds: the generated module needs no grizzle package")
