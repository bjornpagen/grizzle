/**
 * The first part of `grizzle generate`: run each configured installation's schema modules, confined to schema
 * imports, and describe what they export as that installation's one compile input, under its declared key (the
 * TypeScript API's descOf).
 *
 * An installation's modules are loaded by one import of one fixed specifier, `grizzle:schemas`, whose module a load
 * hook writes: one `export * as` per module of the installation, so one import yields every module's namespace. While it loads, a resolve hook
 * confines every schema module's imports: the TypeScript API (`@bjornpagen/grizzle-schema`, its `flow`, and den's flow
 * constructors) and other `*.schema.ts` modules by a relative or `#` subpath; any other import is refused (GZ0010) and the run
 * reports it. Both hooks are removed once the import settles.
 */

import { registerHooks } from "node:module"
import { fileURLToPath, pathToFileURL } from "node:url"
import { jsonString } from "@bjornpagen/grizzle-engine/protocol"
import type { CompileInput } from "@bjornpagen/grizzle-schema/desc"
import { descOf, type ModuleExport } from "@bjornpagen/grizzle-schema/desc-of"
import { encodeInput } from "@bjornpagen/grizzle-schema/wire"
import { Array as Arr, Effect, Path, Predicate, Record as Rec, String as Str } from "effect"
import { type Installation, isModulePath } from "#cli/config.ts"
import { type CliError, cliError, EngineFault, Refused } from "#cli/errors.ts"
import type { Project } from "#cli/project.ts"

/** The specifiers a schema module may import beside other schema modules. */
const schemaImports: ReadonlyArray<string> = [
	"@bjornpagen/grizzle-schema",
	"@bjornpagen/grizzle-schema/flow",
	"@bjornpagen/den/flow"
]

/**
 * The specifier the modules are loaded by. It resolves to a URL naming the modules it loads, so a run over other
 * modules loads a module of its own, where one URL would answer every run with the first run's namespaces.
 */
const schemasSpecifier = "grizzle:schemas"

/** One installation's compile input and its canonical text. */
export interface Described {
	readonly input: CompileInput
	readonly text: string
}

/** Whether `url` is a schema module's: a `file:` URL whose path ends `.schema.ts`. */
const isSchemaModule = (url: string): boolean =>
	Str.startsWith("file:")(url) && Str.endsWith(".schema.ts")(fileURLToPath(url))

const isRelative = (specifier: string): boolean =>
	Str.startsWith("./")(specifier) || Str.startsWith("../")(specifier)

/**
 * Whether the module a schema module resolved by a relative or `#` specifier may be imported: another schema module
 * inside the project root, outside its `migrations/` and `node_modules/`.
 */
const admittedModule = (fromRoot: (url: string) => string, url: string): boolean =>
	isSchemaModule(url) && isModulePath(fromRoot(url))

/** The `grizzle:schemas` module: one namespace export per configured module, `m0`, `m1`, ... in configured order. */
const schemasSource = (urls: ReadonlyArray<string>): string =>
	Arr.join(
		Arr.map(urls, (url, i) => `export * as m${i} from ${jsonString(url)}`),
		"\n"
	)

/**
 * Imports every module at `urls` under the confinement, to the namespace of `grizzle:schemas`, recording each refused
 * import into `refused` (the import then fails).
 */
const importConfined = (
	fromRoot: (url: string) => string,
	urls: ReadonlyArray<string>,
	refused: Array<string>
): Promise<unknown> => {
	const url = `${schemasSpecifier}?${encodeURIComponent(Arr.join(urls, "\n"))}`
	const refuse = (parent: string, specifier: string): never => {
		const message = `${fromRoot(parent)} GZ0010 a schema module imports only ${Arr.join(schemaImports, ", ")} and other *.schema.ts modules inside the project, not ${jsonString(specifier)}`
		refused.push(message)
		throw new Error(message)
	}
	const hooks = registerHooks({
		resolve: (specifier, context, nextResolve) => {
			const parent = context.parentURL
			if (specifier === schemasSpecifier && parent === import.meta.url) {
				return { url, shortCircuit: true }
			}
			if (
				parent === undefined ||
				!isSchemaModule(parent) ||
				Arr.contains(schemaImports, specifier)
			) {
				return nextResolve(specifier, context)
			}
			if (!isRelative(specifier) && !Str.startsWith("#")(specifier)) {
				return refuse(parent, specifier)
			}
			const resolved = nextResolve(specifier, context)
			return admittedModule(fromRoot, resolved.url) ? resolved : refuse(parent, specifier)
		},
		load: (loaded, context, nextLoad) =>
			loaded === url
				? { format: "module", source: schemasSource(urls), shortCircuit: true }
				: nextLoad(loaded, context)
	})
	return import("grizzle:schemas").finally(() => hooks.deregister())
}

const describedRefusal = (project: Project, line: string): CliError =>
	cliError(new Refused({ diagnostics: [`${project.configFile} ${line}`] }))

/** Runs one installation's schema modules and describes them: its compile input, under its key. */
const describeInstallation = (
	project: Project,
	installation: Installation
): Effect.Effect<Described, CliError, Path.Path> =>
	Effect.gen(function* () {
		const path = yield* Path.Path
		const toSlashes = (p: string): string => Arr.join(Str.split(path.sep)(p), "/")
		const modules = installation.modules
		const urls = Arr.map(modules, (m) => pathToFileURL(`${project.root}/${m}`).href)
		const refused: Array<string> = []
		const namespace = yield* Effect.tryPromise({
			try: () =>
				importConfined(
					(url) => toSlashes(path.relative(project.root, fileURLToPath(url))),
					urls,
					refused
				),
			catch: (cause) =>
				Arr.isArrayNonEmpty(refused)
					? cliError(new Refused({ diagnostics: refused }))
					: describedRefusal(
							project,
							`GZ0904 a schema module failed to run: ${Error.isError(cause) ? cause.message : String(cause)}`
						)
		})
		if (Arr.isArrayNonEmpty(refused)) {
			return yield* cliError(new Refused({ diagnostics: refused }))
		}
		if (!Predicate.isObject(namespace)) {
			return yield* cliError(
				new EngineFault({ detail: "the schema modules' import yielded no namespace" })
			)
		}
		const exports: Array<ModuleExport> = []
		for (const [i, module] of modules.entries()) {
			const ns = Reflect.get(namespace, `m${i}`)
			if (!Predicate.isObject(ns)) {
				return yield* cliError(new EngineFault({ detail: `the namespace of ${module} is missing` }))
			}
			for (const name of Rec.keys(ns)) {
				exports.push({ module, export: name, value: Reflect.get(ns, name) })
			}
		}
		const described = descOf(installation.key, project.root, exports)
		switch (described.kind) {
			case "noLayer":
				return yield* describedRefusal(
					project,
					`GZ0104 the installation ${installation.key.text}'s schema modules declare no schema layer: an installation is one root layer`
				)
			case "refused": {
				const lines = Arr.map(
					described.refusals,
					(r) => `${r.file}:${r.line}:${r.column} ${r.code} ${r.message}`
				)
				return Arr.isArrayNonEmpty(lines)
					? yield* cliError(new Refused({ diagnostics: lines }))
					: yield* cliError(
							new EngineFault({ detail: "the schema modules were refused with no refusal" })
						)
			}
			case "described": {
				const input = described.input
				const written = encodeInput(input)
				return written.kind === "refused"
					? yield* cliError(
							new EngineFault({
								detail: `the compile input of ${input.installation} is no canonical text: ${written.refusal.path} ${written.refusal.message}`
							})
						)
					: { input, text: written.text }
			}
		}
	})

/** Runs the project's schema modules and describes them: every installation's compile input, by key. */
export const describe = (
	project: Project
): Effect.Effect<ReadonlyArray<Described>, CliError, Path.Path> =>
	Effect.forEach(project.config.installations, (installation) =>
		describeInstallation(project, installation)
	)
