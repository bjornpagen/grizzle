/**
 * The packages a customer resolves, packed: `node scripts/pack.ts <out-dir> <version>` writes one tarball per published
 * package into <out-dir> and prints each tarball's path, one a line.
 *
 * A workspace package exports its TypeScript sources, which Node refuses to strip under node_modules
 * (ERR_UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING), and states no version, so `workspace:*` cannot be rewritten. Packed,
 * each is JavaScript (node:module's stripTypeScriptTypes of each source: the same bytes, types blanked) beside its
 * declarations (tsc's), its exports, subpath imports and bin pointing at them, every `@bjornpagen/*` at <version>, and
 * nothing else shipped. The packing runs in a scratch workspace holding the repository's catalog, so pnpm rewrites
 * `catalog:` and `workspace:*` as a publish does.
 */
import { execFileSync } from "node:child_process"
import {
	copyFileSync,
	cpSync,
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync
} from "node:fs"
import { stripTypeScriptTypes } from "node:module"
import { dirname, join, relative, resolve } from "node:path"
import { engineSource } from "@bjornpagen/grizzle-engine/source"
import {
	isJsonMembers,
	type Json,
	type JsonMembers,
	jsonFileText,
	jsonText,
	jsonValue
} from "@bjornpagen/grizzle-text/utf8"

/** The packages a customer installs: the command line and the two modules a generated module imports, and theirs. */
const published = ["text", "schema", "engine", "run", "edge", "cli"] as const

const [outArg, version] = process.argv.slice(2)
if (outArg === undefined || version === undefined) {
	process.stderr.write("usage: node scripts/pack.ts <out-dir> <version>\n")
	process.exit(64)
}
const root = resolve(dirname(new URL(import.meta.url).pathname), "..")
const out = resolve(outArg)
const scratch = join(out, "scratch")
rmSync(scratch, { recursive: true, force: true })
mkdirSync(scratch, { recursive: true })

const sources = (dir: string): ReadonlyArray<string> =>
	readdirSync(dir, { recursive: true, encoding: "utf8" })
		.filter((f) => f.endsWith(".ts") && !f.endsWith(".d.ts"))
		.sort()

/** `./src/x.ts` as its packed JavaScript and declarations. */
const target = (spec: string): { readonly types: string; readonly default: string } => {
	if (!spec.startsWith("./src/") || !spec.endsWith(".ts")) {
		throw new Error(`pack: an export or import that is no source: ${spec}`)
	}
	const base = `./dist/${spec.slice("./src/".length, -".ts".length)}`
	return { types: `${base}.d.ts`, default: `${base}.js` }
}

/** A package manifest's members, read as JSON: an object, its own keys alone. */
const objectOf = (value: Json, what: string): JsonMembers => {
	if (!isJsonMembers(value)) {
		throw new Error(`pack: ${what} is no object`)
	}
	return Object.fromEntries(Object.entries(value))
}

/** A map of a manifest whose every value is a text (exports, imports, bin), or none when the manifest states none. */
const textsOf = (value: Json | undefined, what: string): ReadonlyArray<readonly [string, string]> =>
	value === undefined
		? []
		: Object.entries(objectOf(value, what)).map(([key, spec]) => {
				if (typeof spec !== "string") {
					throw new Error(`pack: ${what}.${key} is no text`)
				}
				return [key, spec] as const
			})

/**
 * A subpath import `#x/*` of `./src/*` resolves each source by its `.ts` name, which the packed package serves as JavaScript
 * and declarations; an import reaching outside src (a test's) is not shipped.
 */
const packedImports = (
	imports: ReadonlyArray<readonly [string, string]>
): ReadonlyArray<readonly [string, { readonly types: string; readonly default: string }]> =>
	imports.flatMap(([key, spec]) =>
		spec === "./src/*" && key.endsWith("/*")
			? [[`${key}.ts`, { types: "./dist/*.d.ts", default: "./dist/*.js" }] as const]
			: []
	)

/** A manifest's members, those that only build or test it gone. */
const shipped = (manifest: JsonMembers): JsonMembers =>
	Object.fromEntries(
		Object.entries(manifest).filter(
			([key]) =>
				!["private", "scripts", "devDependencies", "exports", "imports", "bin"].includes(key)
		)
	)

/**
 * The directories a package ships beside its code: the engine's prebuilt targets (scripts/dev/pack-engine.ts). The packed
 * engine ships no compiler, so its source module states the digest of the compiler beside this tree, and only the engines
 * packed from that digest ship.
 */
const artifacts = ["targets"] as const

for (const name of published) {
	const from = join(root, "packages", name)
	const to = join(scratch, "packages", name)
	const dist = join(to, "dist")
	mkdirSync(dist, { recursive: true })
	for (const file of sources(join(from, "src"))) {
		const js = join(dist, `${file.slice(0, -".ts".length)}.js`)
		mkdirSync(dirname(js), { recursive: true })
		writeFileSync(
			js,
			stripTypeScriptTypes(readFileSync(join(from, "src", file), "utf8"), { mode: "strip" })
		)
	}
	execFileSync(
		join(root, "node_modules/.bin/tsc"),
		[
			"-p",
			join(from, "tsconfig.json"),
			"--outDir",
			dist,
			"--composite",
			"false",
			"--incremental",
			"false",
			"--declaration",
			"--emitDeclarationOnly",
			"--declarationMap",
			"false"
		],
		{ stdio: "inherit" }
	)
	const manifest = objectOf(jsonValue(readFileSync(join(from, "package.json"), "utf8")), name)
	const exports = textsOf(manifest["exports"], "exports").map(([key, spec]) =>
		key === "./package.json" ? ([key, spec] as const) : ([key, target(spec)] as const)
	)
	const imports = packedImports(textsOf(manifest["imports"], "imports"))
	const bin = textsOf(manifest["bin"], "bin").map(
		([key, spec]) => [key, target(spec).default] as const
	)
	const files = ["dist", ...artifacts.filter((dir) => existsSync(join(from, dir)))]
	if (name === "engine") {
		const digest = engineSource()
		writeFileSync(
			join(dist, "source.js"),
			`export const engineSource = () => ${JSON.stringify(digest)}\n`
		)
		if (existsSync(join(from, "targets", digest))) {
			cpSync(join(from, "targets", digest), join(to, "targets", digest), {
				recursive: true
			})
		}
	} else {
		for (const dir of files.slice(1)) {
			cpSync(join(from, dir), join(to, dir), { recursive: true })
		}
	}
	const packed: JsonMembers = {
		...shipped(manifest),
		version,
		exports: Object.fromEntries<Json>(exports),
		...(imports.length === 0 ? {} : { imports: Object.fromEntries(imports) }),
		...(bin.length === 0 ? {} : { bin: Object.fromEntries(bin) }),
		files
	}
	writeFileSync(join(to, "package.json"), jsonFileText(packed))
	copyFileSync(join(root, "LICENSE"), join(to, "LICENSE"))
}

/** The repository's workspace file with its packages the packed ones: its catalog and settings kept. */
const scratchWorkspace = (text: string): string => {
	const lines = text.split("\n")
	const start = lines.indexOf("packages:")
	const after = lines.findIndex(
		(line, i) => i > start && line !== "" && !line.startsWith(" ") && !line.startsWith("\t")
	)
	return [
		...lines.slice(0, start + 1),
		...published.map((p) => `  - packages/${p}`),
		...lines.slice(after === -1 ? lines.length : after)
	].join("\n")
}
writeFileSync(
	join(scratch, "pnpm-workspace.yaml"),
	scratchWorkspace(readFileSync(join(root, "pnpm-workspace.yaml"), "utf8"))
)
writeFileSync(
	join(scratch, "package.json"),
	`${jsonText({ name: "grizzle-pack", private: true })}\n`
)
for (const name of published) {
	const printed = execFileSync("pnpm", ["pack", "--pack-destination", out], {
		cwd: join(scratch, "packages", name),
		encoding: "utf8"
	})
	const tarball = printed.trim().split("\n").at(-1) ?? ""
	process.stdout.write(`${resolve(join(scratch, "packages", name), tarball)}\n`)
}
process.stderr.write(
	`pack: ${published.length} packages at ${version} in ${relative(root, out) || out}\n`
)
