/**
 * The configuration file, `grizzle.config.ts` by convention: its default export is a plain object of exactly these
 * settings, read by its own keys (a spread of another configuration reads the same), every one required:
 *
 *     import type * as g from "@bjornpagen/grizzle"
 *
 *     export default { modules: ["src/qti.schema.ts"], planAdvice: "off", installer: "bootstrapSuperuser" } satisfies g.Config
 *
 * - `modules`: the schema modules, at least one, each once: a `*.schema.ts` path inside the configuration's directory,
 *   or a scoped package specifier (`@metis/standards/level`) resolved from the configuration's directory through the
 *   package's `exports`, as Node resolves an import, to a `*.schema.ts` file. `grizzle generate` runs them, and only
 *   them, and a schema module imports another schema module only where the import resolves to one of them (GZ0010).
 * - `planAdvice`: the plan-advice switch, `"off"` or `"on"`: whether the server's pg_plan_advice holds every generated
 *   statement's plan. Stated, never defaulted.
 * - `installer`: who installs the databases, `"bootstrapSuperuser"` (a local or self-hosted PostgreSQL 19) or
 *   `"managedAdministrator"` (a managed service's administrator). Stated, never defaulted.
 *
 * The configuration's directory is the project root: every path the command line reads or writes, and every path a
 * span or a generated file names, is from there. Its migrations are `migrations/` there, fixed, so the key of the
 * Turbo task that reads them is fixed too.
 */

import { type Installer, jsonString, type PlanAdvice } from "@bjornpagen/grizzle-engine/protocol"
import { Array as Arr, Predicate, Record as Rec, String as Str } from "effect"

/** The specifiers a schema module may import beside other schema modules: the authoring API at the umbrella's subpaths. */
export const schemaImports: ReadonlyArray<string> = ["@bjornpagen/grizzle/schema", "@bjornpagen/grizzle/schema/flow"]

export interface Config {
	readonly modules: Arr.NonEmptyReadonlyArray<string>
	readonly planAdvice: PlanAdvice
	readonly installer: Installer
}

/** What is wrong with a configuration's default export, naming the setting. */
export type ConfigFault =
	| { readonly kind: "noDefaultExport" }
	| { readonly kind: "notAnObject" }
	| { readonly kind: "unknownSetting"; readonly setting: string }
	| { readonly kind: "missingSetting"; readonly setting: keyof Config }
	| { readonly kind: "malformedSetting"; readonly setting: keyof Config; readonly detail: string }

export type ConfigRead =
	| { readonly kind: "read"; readonly config: Config }
	| { readonly kind: "refused"; readonly fault: ConfigFault }

const settings: ReadonlyArray<keyof Config> = ["installer", "modules", "planAdvice"]

const refused = (fault: ConfigFault): ConfigRead => ({ kind: "refused", fault })

const isRecord = (v: unknown): v is Readonly<Record<string, unknown>> =>
	Predicate.isObject(v) && !Arr.isArray(v)

/** A path inside the project root: relative, `/`-separated, every segment a name (none zero-length, `.` or `..`). */
export const isInsidePath = (path: string): boolean =>
	!Str.includes("\\")(path) &&
	Arr.every(Str.split("/")(path), (s) => s !== "" && s !== "." && s !== "..")

/** One path segment a generated file may stand under: no separator, not hidden, not `node_modules`. */
export const isOwnedSegment = (segment: string): boolean =>
	isInsidePath(segment) &&
	!Str.includes("/")(segment) &&
	!Str.startsWith(".")(segment) &&
	segment !== "node_modules"

/**
 * A schema module's path: a `*.schema.ts` file inside the project root, in no hidden directory, `node_modules/` or
 * `migrations/`, so its generated pair lands where generate owns files and never in `migrations/`.
 */
export const isModulePath = (path: string): boolean => {
	const segments = Str.split("/")(path)
	return (
		isInsidePath(path) &&
		Str.endsWith(".schema.ts")(path) &&
		segments[0] !== "migrations" &&
		Arr.every(segments, isOwnedSegment)
	)
}

/**
 * A scoped package specifier naming a module of a workspace package: `@scope/name` and at least one subpath segment,
 * every segment a name. Only scoped specifiers are admitted, so no entry reads both as a path and as a package.
 */
export const isPackageModule = (entry: string): boolean => {
	const segments = Str.split("/")(entry)
	return (
		Str.startsWith("@")(entry) &&
		segments.length >= 3 &&
		!Str.includes("\\")(entry) &&
		Arr.every(segments, (s) => s !== "" && s !== "." && s !== ".." && s !== "@")
	)
}

/** A configured module: a schema module's path inside the project root, or a workspace package's module. */
export const isModuleEntry = (entry: string): boolean =>
	isModulePath(entry) || isPackageModule(entry)

type ModulesRead =
	| { readonly kind: "read"; readonly modules: Config["modules"] }
	| { readonly kind: "refused"; readonly fault: ConfigFault }

const malformedModules = (detail: string): ModulesRead => ({
	kind: "refused",
	fault: { kind: "malformedSetting", setting: "modules", detail }
})

const readModules = (v: unknown): ModulesRead => {
	if (!Arr.isArray(v)) {
		return malformedModules("not an array of paths")
	}
	const seen = new Set<string>()
	for (const m of v) {
		if (!Predicate.isString(m) || !isModuleEntry(m)) {
			return malformedModules(
				"each module is a *.schema.ts path inside the configuration's directory, outside migrations/, node_modules/ and hidden directories, or a scoped package specifier (@scope/name/subpath)"
			)
		}
		if (seen.has(m)) {
			return malformedModules(`${jsonString(m)} is listed twice`)
		}
		seen.add(m)
	}
	const modules = Arr.fromIterable(seen)
	return Arr.isArrayNonEmpty(modules)
		? { kind: "read", modules }
		: malformedModules("no schema module")
}

/** Reads a configuration module's namespace: its default export, checked setting by setting. */
export const readConfig = (namespace: unknown): ConfigRead => {
	if (!isRecord(namespace) || !Rec.has(namespace, "default")) {
		return refused({ kind: "noDefaultExport" })
	}
	const value = namespace["default"]
	if (!isRecord(value)) {
		return refused({ kind: "notAnObject" })
	}
	const [unknownSetting] = Arr.filter(
		Rec.keys(value),
		(key) => !Arr.some(settings, (s) => s === key)
	)
	if (unknownSetting !== undefined) {
		return refused({ kind: "unknownSetting", setting: unknownSetting })
	}
	const [missing] = Arr.filter(settings, (s) => !Rec.has(value, s))
	if (missing !== undefined) {
		return refused({ kind: "missingSetting", setting: missing })
	}
	const modules = readModules(value["modules"])
	if (modules.kind === "refused") {
		return modules
	}
	const planAdvice = value["planAdvice"]
	if (planAdvice !== "off" && planAdvice !== "on") {
		return refused({
			kind: "malformedSetting",
			setting: "planAdvice",
			detail: 'neither "off" nor "on"'
		})
	}
	const installer = value["installer"]
	if (installer !== "bootstrapSuperuser" && installer !== "managedAdministrator") {
		return refused({
			kind: "malformedSetting",
			setting: "installer",
			detail: 'neither "bootstrapSuperuser" nor "managedAdministrator"'
		})
	}
	return { kind: "read", config: { modules: modules.modules, planAdvice, installer } }
}

/** A fault's text, naming the setting. */
export const faultText = (fault: ConfigFault): string => {
	switch (fault.kind) {
		case "noDefaultExport":
			return "the configuration has no default export"
		case "notAnObject":
			return "the configuration's default export is no plain object"
		case "unknownSetting":
			return `the configuration has no setting ${jsonString(fault.setting)}; its settings are ${Arr.join(settings, ", ")}`
		case "missingSetting":
			return `the configuration's setting ${fault.setting} is missing`
		case "malformedSetting":
			return `the configuration's setting ${fault.setting} is malformed: ${fault.detail}`
	}
}
