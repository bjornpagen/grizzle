import type { Json } from "@bjornpagen/grizzle-text/utf8"
import { Array as Arr, Record } from "effect"
import {
	type PackageKey,
	type PackageManifest,
	printJson,
	printPackageJson
} from "#emit/printer.ts"
import type { AuthorConfig } from "#model/author-config.ts"
import generatorManifest from "#package.json" with { type: "json" }

export interface EmittedFile {
	readonly content: string
	readonly path: string
}

/**
 * The packages a generated package names, by field: the packages its runtime and its CLI import, and the packages it is
 * checked with. Each is written `catalog:`, so the workspace the package joins states every version, in its catalog,
 * under its lockfile: a workspace whose catalog lacks one of them refuses to install the package.
 */
const cataloged = {
	dependencies: ["@effect/platform-node", "arkregex", "effect"],
	devDependencies: ["@types/node", "typescript"]
} as const

/** Each listed package from its workspace's catalog, by name. */
const catalogOf = (names: ReadonlyArray<string>): Record<string, Json> =>
	Record.fromEntries(Arr.map(names, (name) => [name, "catalog:"] as const))

/**
 * The generated package's own compiler options: what its code needs whatever base it extends. It is
 * a Node ES module program, so NodeNext resolves its imports as Node does and emits ES modules for
 * its `"type": "module"`; its imports name `.ts` files, so it emits nothing unless built; it is
 * typed against ESNext and Node only. Every other option, strictness included, and every language
 * service plugin are the base's (`AuthorConfig["tsconfig"]`).
 */
const compilerOptions = {
	allowImportingTsExtensions: true,
	lib: ["ESNext"],
	module: "NodeNext",
	moduleResolution: "NodeNext",
	noEmit: true,
	types: ["node"]
} as const

/**
 * The build's compiler options: JavaScript into `dist/`, and no declaration files, whatever the base
 * says. A generated package is a command, not a library: its manifest exports nothing and its
 * `imports` read types from `src/`, so a declaration file would have no reader, and printing one
 * serializes every inferred schema type, which TypeScript refuses (TS7056) for a large enough
 * request schema.
 */
const buildOptions = {
	allowImportingTsExtensions: false,
	declaration: false,
	noEmit: false,
	outDir: "dist",
	rewriteRelativeImportExtensions: true,
	rootDir: "."
} as const

/**
 * Emits `package.json`, `tsconfig.json` and `tsconfig.build.json` (design 4.2, 4.3; X12), sorted by
 * path. The package names every package it imports or is checked with from its workspace's catalog (cataloged), and
 * admits the Node versions the generator admits. Its `tsconfig.json` extends the author's base
 * (`config.tsconfig.extends`) and states only its own options (compilerOptions), so the package is
 * checked under the consumer's options and language service plugins and declares none of its own.
 * Both tsc scripts run one checker (`--checkers 1`): full checking at under half the default peak
 * memory.
 */
export const emitPackageFiles = (config: AuthorConfig): readonly EmittedFile[] => {
	const manifest: PackageManifest = new Map<PackageKey, Json>([
		["bin", { [config.binName]: "dist/src/bin.js" }],
		["dependencies", catalogOf(cataloged.dependencies)],
		["devDependencies", catalogOf(cataloged.devDependencies)],
		["engines", { node: generatorManifest.engines.node }],
		["files", ["dist", "README.md"]],
		["name", config.package.name],
		[
			"scripts",
			{
				build: "tsc -p tsconfig.build.json --checkers 1",
				typecheck: "tsc --noEmit --checkers 1"
			}
		],
		["type", "module"],
		["imports", { "#*.ts": { types: "./src/*.ts", default: "./dist/src/*.js" } }],
		["version", config.package.version]
	])
	const tsconfig: Json = {
		compilerOptions,
		exclude: ["node_modules", "dist"],
		extends: config.tsconfig.extends,
		include: ["src"]
	}
	const tsconfigBuild: Json = {
		compilerOptions: buildOptions,
		exclude: ["node_modules", "dist"],
		extends: "./tsconfig.json",
		include: ["src/**/*.ts"]
	}
	return [
		{ content: printPackageJson(manifest), path: "package.json" },
		{ content: printJson(tsconfigBuild), path: "tsconfig.build.json" },
		{ content: printJson(tsconfig), path: "tsconfig.json" }
	]
}
