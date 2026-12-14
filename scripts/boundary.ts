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
 *    The frozen host interface (compiler/lower/test/golden/host/transport.g.d.ts: pg transport and Effect, what every
 *    generated login module consumes) type-checks there too, against the Effect the app installs.
 * 4. The dependency closure (CUTOVER-3 T2): removes every @bjornpagen package from the consumer's node_modules and
 *    runs consumer.mjs again; it must hold, so a deployed app needs no grizzle package. Red until the erasure lands.
 *
 * Prints one line a check and exits non-zero on the first failure, naming it.
 */
import { execFileSync } from "node:child_process"
import {
	copyFileSync,
	existsSync,
	mkdirSync,
	mkdtempDisposableSync,
	readFileSync,
	realpathSync,
	rmSync,
	writeFileSync
} from "node:fs"
import { stripTypeScriptTypes } from "node:module"
import { tmpdir } from "node:os"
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
 * The consumer, outside every directory an ancestor search could reach a package from: Node and tsc search ancestors'
 * node_modules, so a consumer inside the checkout (or under any directory holding node_modules) would silently resolve
 * the workspace's own packages once the packed ones are removed. It is a fresh temporary directory, refused
 * when any ancestor holds node_modules (set TMPDIR elsewhere), and removed when the check ends.
 */
using scratch = mkdtempDisposableSync(join(tmpdir(), "grizzle-boundary-"))
const consumer = realpathSync(scratch.path)
for (let dir = dirname(consumer); ; dir = dirname(dir)) {
	if (existsSync(join(dir, "node_modules"))) {
		throw new Error(`boundary: set TMPDIR outside ${dir} to isolate the consumer`)
	}
	if (dirname(dir) === dir) {
		break
	}
}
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
copyFileSync(
	join(root, "compiler/lower/test/golden/host/transport.g.d.ts"),
	join(consumer, "ts/transport.g.d.ts")
)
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
		files: ["ts/boundary.schema.g.ts", "ts/transport.g.d.ts"]
	})
)
run(join(root, "node_modules/.bin/tsc"), ["-p", "tsconfig.json"], consumer)
report("the generated .g.ts type-checks against the packed declarations")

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

/**
 * The erased consumer: a second empty project that never held a grizzle package, its dependencies only what an app
 * supplies (Effect, pg, Node's types), the same generated module and cases copied in. Its run and its type check must
 * hold there, so nothing of grizzle's is reachable however a package manager hoists or links what it once installed.
 */
using erasedScratch = mkdtempDisposableSync(join(tmpdir(), "grizzle-boundary-erased-"))
const erased = realpathSync(erasedScratch.path)
mkdirSync(join(erased, "ts"), { recursive: true })
mkdirSync(join(erased, "js"), { recursive: true })
writeFileSync(
	join(erased, "package.json"),
	JSON.stringify({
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
writeFileSync(join(erased, "pnpm-workspace.yaml"), "packages: []\n")
run("pnpm", ["install", "--prefer-offline"], erased)
for (const file of [
	"ts/boundary.schema.g.ts",
	"ts/transport.g.d.ts",
	"js/boundary.schema.g.js",
	"js/boundary.schema.g.d.ts",
	"consumer.mjs",
	"tsconfig.json"
]) {
	copyFileSync(join(consumer, file), join(erased, file))
}
report(
	"installed an empty project of Effect, pg and Node's types alone, the generated module beside it"
)
process.stdout.write(run("node", [...HARDENED_FLAGS, "consumer.mjs"], erased))
run(join(root, "node_modules/.bin/tsc"), ["-p", "tsconfig.json"], erased)
report("the erased run and type check hold: the generated module needs no grizzle package")
