/**
 * The first part of `grizzle generate`: run the configuration's schema modules, confined to schema imports, and
 * describe what they export as one compile input per installation (docs/desc.md, the TypeScript API's descOf).
 *
 * The modules are loaded by one import of one fixed specifier, `grizzle:schemas`, whose module a load hook writes: one
 * `export * as` per configured module, so one import yields every module's namespace. While it loads, a resolve hook
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
 * confines every schema module's imports: the TypeScript API (`@bjornpagen/grizzle-schema`, its `flow`, and den's flow
 * constructors) and other `*.schema.ts` modules by a relative or `#` subpath; any other import is refused (GZ0010) and the run
 * reports it. Both hooks are removed once the import settles.
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * confines every schema module's imports: the TypeScript API at the umbrella's subpaths (`@bjornpagen/grizzle/schema`, its `flow`, and den's flow
 * constructors), and any specifier (relative, `#` or a workspace package's) that resolves to a module the configuration
 * lists; any other import is refused (GZ0010, naming the module and the fix) and the run reports it. A listed package
 * module resolves from the configuration's directory, through its package's `exports`, and is described under its
 * file's path from the project root (`../standards/src/level.schema.ts`), so its generated pair is written beside it,
 * in the package that owns it, and nothing of it in the importing project. Both hooks are removed once the import
 * settles.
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
 */

import { registerHooks } from "node:module"
import { fileURLToPath, pathToFileURL } from "node:url"
import { jsonString } from "@bjornpagen/grizzle-engine/protocol"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import type { CompileInput } from "@bjornpagen/grizzle-schema/desc"
import { descOf, type ModuleExport } from "@bjornpagen/grizzle-schema/desc-of"
import { encodeInput } from "@bjornpagen/grizzle-schema/wire"
import { Array as Arr, Effect, Path, Predicate, Record as Rec, String as Str } from "effect"
import { isModulePath } from "#cli/config.ts"
import { type CliError, cliError, EngineFault, Refused } from "#cli/errors.ts"
import type { Project } from "#cli/project.ts"

/** The specifiers a schema module may import beside other schema modules. */
const schemaImports: ReadonlyArray<string> = [
	"@bjornpagen/grizzle-schema",
	"@bjornpagen/grizzle-schema/flow",
	"@bjornpagen/den/flow"
]

=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import * as g from "@bjornpagen/grizzle-schema"
import type { CompileInput } from "@bjornpagen/grizzle-schema/desc"
import { descOf, type ModuleExport } from "@bjornpagen/grizzle-schema/desc-of"
import { SurfaceRefusal } from "@bjornpagen/grizzle-schema/surface"
import { encodeInput } from "@bjornpagen/grizzle-schema/wire"
import { Array as Arr, Effect, Path, Predicate, Record as Rec, String as Str } from "effect"
import { type Config, isPackageModule, schemaImports } from "#cli/config.ts"
import {
	type CliError,
	cliError,
	EngineFault,
	type ImportRefusal,
	ImportsRefused,
	ModuleFailed,
	Refused
} from "#cli/errors.ts"
import type { Project } from "#cli/project.ts"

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
/**
 * The specifier the modules are loaded by. It resolves to a URL naming the modules it loads, so a run over other
 * modules loads a module of its own, where one URL would answer every run with the first run's namespaces.
 */
const schemasSpecifier = "grizzle:schemas"

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** The specifier a schema module's import of the TypeScript API resolves to: its namespace, each function guarded. */
const surfaceSpecifier = "grizzle:surface"

/** The TypeScript API's specifier as a schema module imports it (config.ts schemaImports). */
const apiSpecifier = "@bjornpagen/grizzle/schema"

/**
 * The `grizzle:surface` module: the TypeScript API's every export by its name, each function guarded (the schema
 * package's surface.ts `surfaced`), so a schema module's call lacking an argument is refused where it is written.
 */
const surfaceSource = (apiUrl: string, surfaceUrl: string, names: ReadonlyArray<string>): string =>
	Arr.join(
		[
			`import * as raw from ${jsonString(apiUrl)}`,
			`import { surfaced } from ${jsonString(surfaceUrl)}`,
			"const s = surfaced(raw)",
			...Arr.map(
				names,
				(name, i) => `const v${i} = s[${jsonString(name)}]; export { v${i} as ${name} }`
			)
		],
		"\n"
	)

/** A refusal the guard threw, as a diagnostic line at the call it refused. */
const surfaceLine = (fromRoot: (file: string) => string, r: SurfaceRefusal): string =>
	`${fromRoot(r.span.file)}:${r.span.line}:${r.span.column} ${r.code} ${r.message}`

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
/** One installation's compile input and its canonical text. */
export interface Described {
	readonly input: CompileInput
	readonly text: string
}

/** Whether `url` is a schema module's: a `file:` URL whose path ends `.schema.ts`. */
const isSchemaModule = (url: string): boolean =>
	Str.startsWith("file:")(url) && Str.endsWith(".schema.ts")(fileURLToPath(url))

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
const isRelative = (specifier: string): boolean =>
	Str.startsWith("./")(specifier) || Str.startsWith("../")(specifier)

/**
 * Whether the module a schema module resolved by a relative or `#` specifier may be imported: another schema module
 * inside the project root, outside its `migrations/` and `node_modules/`.
 */
const admittedModule = (fromRoot: (url: string) => string, url: string): boolean =>
	isSchemaModule(url) && isModulePath(fromRoot(url))

=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** The `grizzle:schemas` module: one namespace export per configured module, `m0`, `m1`, ... in configured order. */
const schemasSource = (urls: ReadonlyArray<string>): string =>
	Arr.join(
		Arr.map(urls, (url, i) => `export * as m${i} from ${jsonString(url)}`),
		"\n"
	)

/**
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * Imports every configured module under the confinement, to the namespace of `grizzle:schemas`, recording each refused
 * import into `refused` (the import then fails). `entries` are the configured modules, each a `file:` URL (a path
 * inside the project) or a package specifier, which resolves from `configUrl`. Every one is resolved first, through the
 * hook, so a schema module's import is admitted exactly when it resolves to one of their URLs.
 */
const importConfined = (
	fromRoot: (url: string) => string,
	configUrl: string,
	entries: ReadonlyArray<string>,
	resolved: Array<string>,
	refused: Array<ImportRefusal>
): Promise<unknown> => {
	const names = Rec.keys(g)
	const surfaceUrl = import.meta.resolve("@bjornpagen/grizzle-schema/surface")
	const url = `${schemasSpecifier}?${encodeURIComponent(Arr.join(entries, "\n"))}`
	const listed = new Set<string>()
	const refuse = (parent: string, specifier: string): never => {
		refused.push({ module: fromRoot(parent), specifier })
		throw new Error(
			`GZ0010 a schema module may not import ${jsonString(specifier)}: add it to modules`
		)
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
	}
	const hooks = registerHooks({
		resolve: (specifier, context, nextResolve) => {
			const parent = context.parentURL
			if (specifier === schemasSpecifier && parent === import.meta.url) {
				return { url, shortCircuit: true }
			}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			if (parent === url || (parent === import.meta.url && Arr.contains(entries, specifier))) {
				return nextResolve(specifier, { ...context, parentURL: configUrl })
			}
			if (specifier === apiSpecifier && parent !== undefined && isSchemaModule(parent)) {
				/** The guarded namespace of the API at the URL this import resolves it to, named in the module's own URL. */
				const at = nextResolve(specifier, context).url
				return { url: `${surfaceSpecifier}?${encodeURIComponent(at)}`, shortCircuit: true }
			}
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
			if (
				parent === undefined ||
				!isSchemaModule(parent) ||
				Arr.contains(schemaImports, specifier)
			) {
				return nextResolve(specifier, context)
			}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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

/** Runs the project's schema modules and describes them: every installation's compile input, by root. */
export const describe = (
	project: Project
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			const target = nextResolve(specifier, context)
			return listed.has(target.url) && isSchemaModule(target.url)
				? target
				: refuse(parent, specifier)
		},
		load: (loaded, context, nextLoad) =>
			loaded === url
				? { format: "module", source: schemasSource(entries), shortCircuit: true }
				: Str.startsWith(`${surfaceSpecifier}?`)(loaded)
					? {
							format: "module",
							source: surfaceSource(
								decodeURIComponent(Str.slice(surfaceSpecifier.length + 1)(loaded)),
								surfaceUrl,
								names
							),
							shortCircuit: true
						}
					: nextLoad(loaded, context)
	})
	return Promise.try(() => {
		for (const entry of entries) {
			const at = import.meta.resolve(entry)
			if (!isSchemaModule(at)) {
				refused.push({ module: fromRoot(configUrl), specifier: entry })
				throw new Error(
					`GZ0010 the configured module ${jsonString(entry)} resolves to no *.schema.ts file`
				)
			}
			listed.add(at)
			resolved.push(at)
		}
	})
		.then(() => import("grizzle:schemas"))
		.finally(() => hooks.deregister())
}

/**
 * Each listed package module's file: its specifier resolved from the configuration's directory, as Node resolves an
 * import, through its package's `exports` (the resolution describe runs it by). Where generate writes its pair.
 */
export const packageModuleFiles = (
	project: Project,
	modules: Config["modules"]
): Effect.Effect<ReadonlyMap<string, string>, CliError> =>
	Effect.try({
		try: () => {
			const configUrl = pathToFileURL(`${project.root}/${project.configFile}`).href
			const packages = Arr.filter(modules, isPackageModule)
			const hooks = registerHooks({
				resolve: (specifier, context, nextResolve) =>
					context.parentURL === import.meta.url && Arr.contains(packages, specifier)
						? nextResolve(specifier, { ...context, parentURL: configUrl })
						: nextResolve(specifier, context)
			})
			try {
				return new Map(
					Arr.map(packages, (m) => [m, fileURLToPath(import.meta.resolve(m))] as const)
				)
			} finally {
				hooks.deregister()
			}
		},
		catch: (cause) =>
			cliError(
				new ModuleFailed({
					file: project.configFile,
					detail: Error.isError(cause) ? cause.message : String(cause)
				})
			)
	})

/** Runs the project's schema modules `modules` and describes them: every installation's compile input, by root. */
export const describe = (
	project: Project,
	modules: Config["modules"]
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
): Effect.Effect<ReadonlyArray<Described>, CliError, Path.Path> =>
	Effect.gen(function* () {
		const path = yield* Path.Path
		const toSlashes = (p: string): string => Arr.join(Str.split(path.sep)(p), "/")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
		const modules = project.config.modules
		const urls = Arr.map(modules, (m) => pathToFileURL(`${project.root}/${m}`).href)
		const refused: Array<string> = []
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		const configUrl = pathToFileURL(`${project.root}/${project.configFile}`).href
		const entries = Arr.map(modules, (m) =>
			isPackageModule(m) ? m : pathToFileURL(`${project.root}/${m}`).href
		)
		const refused: Array<ImportRefusal> = []
		const resolved: Array<string> = []
		const fromProject = (file: string): string => toSlashes(path.relative(project.root, file))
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
		const namespace = yield* Effect.tryPromise({
			try: () =>
				importConfined(
					(url) => toSlashes(path.relative(project.root, fileURLToPath(url))),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
					configUrl,
					entries,
					resolved,
					refused
				),
			catch: (cause) =>
				cliError(
					Arr.isArrayNonEmpty(refused)
						? new ImportsRefused({ imports: refused })
						: cause instanceof SurfaceRefusal
							? new Refused({ diagnostics: [surfaceLine(fromProject, cause)] })
							: new ModuleFailed({
									file: project.configFile,
									detail: Error.isError(cause) ? cause.message : String(cause)
								})
				)
		})
		if (Arr.isArrayNonEmpty(refused)) {
			return yield* cliError(new ImportsRefused({ imports: refused }))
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
		}
		if (!Predicate.isObject(namespace)) {
			return yield* cliError(
				new EngineFault({ detail: "the schema modules' import yielded no namespace" })
			)
		}
		const exports: Array<ModuleExport> = []
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
		for (const [i, module] of modules.entries()) {
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		for (const [i, entry] of modules.entries()) {
			const at = resolved[i]
			const module =
				at === undefined ? entry : toSlashes(path.relative(project.root, fileURLToPath(at)))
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
			const ns = Reflect.get(namespace, `m${i}`)
			if (!Predicate.isObject(ns)) {
				return yield* cliError(new EngineFault({ detail: `the namespace of ${module} is missing` }))
			}
			for (const name of Rec.keys(ns)) {
				exports.push({ module, export: name, value: Reflect.get(ns, name) })
			}
		}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
		const described = descOf(project.root, exports)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		/** A guarded call a rule's body makes as describe runs it is refused as one at import is. */
		const described = yield* Effect.try({
			try: () => descOf(project.root, exports),
			catch: (cause) =>
				cause instanceof SurfaceRefusal
					? cliError(new Refused({ diagnostics: [surfaceLine(fromProject, cause)] }))
					: cliError(
							new EngineFault({ detail: Error.isError(cause) ? cause.message : String(cause) })
						)
		})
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
		if (described.kind === "refused") {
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
		const out: Array<Described> = []
		for (const input of described.inputs) {
			const written = encodeInput(input)
			if (written.kind === "refused") {
				return yield* cliError(
					new EngineFault({
						detail: `the compile input of ${input.description.root} is no canonical text: ${written.refusal.path} ${written.refusal.message}`
					})
				)
			}
			out.push({ input, text: written.text })
		}
		return out
	})
