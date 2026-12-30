/**
 * The configuration file, `grizzle.config.ts` by convention: its default export is a plain object of exactly these
 * settings, read by its own keys (a spread of another configuration reads the same), every one required:
 *
 *     import type * as gConfig from "@bjornpagen/grizzle"
 *
 *     export default {
 *       modules: ["src/qti.schema.ts"],
 *       planAdvice: "off",
 *       installer: "bootstrapSuperuser",
 *       retirements: []
 *     } satisfies gConfig.Config
 *
 * - `modules`: the schema modules, at least one, each once: a `*.schema.ts` path inside the configuration's directory,
 *   or a scoped package specifier (`@metis/standards/level`) resolved from the configuration's directory through the
 *   package's `exports`, as Node resolves an import, to a `*.schema.ts` file. `grizzle generate` runs them, and only
 *   them, and a schema module imports another schema module only where the import resolves to one of them (GZ0010).
 * - `planAdvice`: the plan-advice switch, `"off"` or `"on"`: whether the server's pg_plan_advice holds every generated
 *   statement's plan. Stated, never defaulted.
 * - `installer`: who installs the databases, `"bootstrapSuperuser"` (a local or self-hosted PostgreSQL 19) or
 *   `"managedAdministrator"` (a managed service's administrator). Stated, never defaulted.
 * - `retirements`: each installation's declared retirement of its committed generation, `{ root, ordinal }` (a root at
 *   most once, `ordinal` the committed generation it retires): an advance whose write functions cannot serve beside the
 *   committed ones migrates only under its installation's declaration (the folder's window alone, breaking); an
 *   installation it names none of declares none. Stated, never defaulted (`[]` declares none). Remove a retirement
 *   entry in the same commit that drafts its folder: `grizzle check`, `grizzle plan`, and `grizzle migrate new` all
 *   refuse a stale (`GZ1017`), unused (`GZ1018`), or stray (`GZ0902`) entry.
 *
 * The configuration's directory is the project root: every path the command line reads or writes, and every path a
 * span or a generated file names, is from there. Its migrations are `migrations/` there, fixed, so the key of the
 * Turbo task that reads them is fixed too.
 */

import { type Installer, jsonString, type PlanAdvice } from "@bjornpagen/grizzle-text/protocol"
import { Array as Arr, Predicate, Record as Rec, String as Str } from "effect"

/** The specifiers a schema module may import beside other schema modules: the authoring API at the umbrella's subpaths. */
export const schemaImports: ReadonlyArray<string> = [
	"@bjornpagen/grizzle/schema",
	"@bjornpagen/grizzle/schema/flow"
]

/** One installation's declared retirement: its root and the committed generation it retires. */
export interface Retirement {
	readonly root: string
	readonly ordinal: number
}

/**
 * One external publisher's committed `interface.json` catalog pinned by SHA-256 digest: its installation root, the
 * relative path or scoped package specifier to its `interface.json`, and the 64-hex SHA-256 digest of that file.
 */
export interface ExternalCatalog {
	readonly root: string
	readonly interface: string
	readonly sha256: string
}

/** A standalone or same-bundle project configuration with no external published catalogs. */
export interface StandaloneConfig {
	readonly modules: Arr.NonEmptyReadonlyArray<string>
	readonly planAdvice: PlanAdvice
	readonly installer: Installer
	readonly retirements: ReadonlyArray<Retirement>
}

/** A consumer project configuration declaring external published catalogs pinned by SHA-256 digest. */
export interface ConsumerConfig extends StandaloneConfig {
	readonly externalCatalogs: ReadonlyArray<ExternalCatalog>
}

export type Config = StandaloneConfig | ConsumerConfig

/** Every setting name a configuration object may state. */
export type ConfigSetting = keyof ConsumerConfig

/** What is wrong with a configuration's default export, naming the setting. */
export type ConfigFault =
	| { readonly kind: "noDefaultExport" }
	| { readonly kind: "notAnObject" }
	| { readonly kind: "unknownSetting"; readonly setting: string }
	| { readonly kind: "missingSetting"; readonly setting: ConfigSetting }
	| { readonly kind: "malformedSetting"; readonly setting: ConfigSetting; readonly detail: string }

export type ConfigRead =
	| { readonly kind: "read"; readonly config: ConsumerConfig }
	| { readonly kind: "refused"; readonly fault: ConfigFault }

const requiredSettings: ReadonlyArray<keyof StandaloneConfig> = [
	"installer",
	"modules",
	"planAdvice",
	"retirements"
]

const allowedSettings: ReadonlyArray<ConfigSetting> = [
	"externalCatalogs",
	"installer",
	"modules",
	"planAdvice",
	"retirements"
]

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
const isModuleEntry = (entry: string): boolean => isModulePath(entry) || isPackageModule(entry)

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

type RetirementsRead =
	| { readonly kind: "read"; readonly retirements: ReadonlyArray<Retirement> }
	| { readonly kind: "refused"; readonly fault: ConfigFault }

const malformedRetirements = (detail: string): RetirementsRead => ({
	kind: "refused",
	fault: { kind: "malformedSetting", setting: "retirements", detail }
})

/** The declared retirements: each `{ root, ordinal }` exactly, `ordinal` a whole number, a root at most once. */
const readRetirements = (v: unknown): RetirementsRead => {
	if (!Arr.isArray(v)) {
		return malformedRetirements("not an array of { root, ordinal }")
	}
	const read: Array<Retirement> = []
	for (const r of v) {
		if (
			!isRecord(r) ||
			!Arr.every(Rec.keys(r), (k) => k === "root" || k === "ordinal") ||
			!Predicate.isString(r["root"]) ||
			!Number.isSafeInteger(r["ordinal"]) ||
			!Predicate.isNumber(r["ordinal"]) ||
			r["ordinal"] < 0
		) {
			return malformedRetirements(
				"each retirement is { root, ordinal }: the installation's root and the committed generation it retires, a whole number"
			)
		}
		const root = r["root"]
		if (Arr.some(read, (x) => x.root === root)) {
			return malformedRetirements(`${jsonString(root)} declares two retirements`)
		}
		read.push({ root, ordinal: r["ordinal"] })
	}
	return { kind: "read", retirements: read }
}

const hexDigits = "0123456789abcdef"

/** A SHA-256 digest's text: 64 lower-case hexadecimal digits. */
const isSha256Hex = (v: unknown): v is string =>
	Predicate.isString(v) &&
	v.length === 64 &&
	Arr.every(Str.split("")(v), (c) => Str.includes(c)(hexDigits))

/**
 * A portable external catalog path: relative path (allowing `../` sibling workspace paths, no leading `/`, no `\`, no
 * NUL, ending in `.json`) or a scoped workspace package specifier (`@scope/name/...`).
 */
const isExternalCatalogPath = (entry: string): boolean => {
	if (entry.length === 0 || Str.includes("\\")(entry) || Str.includes("\0")(entry)) {
		return false
	}
	if (isPackageModule(entry)) {
		return true
	}
	if (Str.startsWith("/")(entry) || !Str.endsWith(".json")(entry)) {
		return false
	}
	const segments = Str.split("/")(entry)
	return Arr.every(segments, (s) => s !== "")
}

type ExternalCatalogsRead =
	| { readonly kind: "read"; readonly externalCatalogs: ReadonlyArray<ExternalCatalog> }
	| { readonly kind: "refused"; readonly fault: ConfigFault }

const malformedExternalCatalogs = (detail: string): ExternalCatalogsRead => ({
	kind: "refused",
	fault: { kind: "malformedSetting", setting: "externalCatalogs", detail }
})

/** External published catalogs: each `{ root, interface, sha256 }` exactly, each root once, pinned by 64-hex SHA-256. */
const readExternalCatalogs = (v: unknown): ExternalCatalogsRead => {
	if (!Arr.isArray(v)) {
		return malformedExternalCatalogs("not an array of { root, interface, sha256 }")
	}
	const read: Array<ExternalCatalog> = []
	for (const entry of v) {
		if (
			!isRecord(entry) ||
			!Arr.every(Rec.keys(entry), (k) => k === "root" || k === "interface" || k === "sha256") ||
			!Predicate.isString(entry["root"]) ||
			!isOwnedSegment(entry["root"]) ||
			!Predicate.isString(entry["interface"]) ||
			!isExternalCatalogPath(entry["interface"]) ||
			!isSha256Hex(entry["sha256"])
		) {
			return malformedExternalCatalogs(
				"each externalCatalog is { root, interface, sha256 }: a plain root name, a relative *.json path or scoped package specifier, and a 64-lowercase-hex SHA-256 digest"
			)
		}
		const root = entry["root"]
		if (Arr.some(read, (x) => x.root === root)) {
			return malformedExternalCatalogs(`${jsonString(root)} lists two external catalogs`)
		}
		read.push({ root, interface: entry["interface"], sha256: entry["sha256"] })
	}
	return { kind: "read", externalCatalogs: read }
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
		(key) => !Arr.some(allowedSettings, (s) => s === key)
	)
	if (unknownSetting !== undefined) {
		return refused({ kind: "unknownSetting", setting: unknownSetting })
	}
	const [missing] = Arr.filter(requiredSettings, (s) => !Rec.has(value, s))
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
	const retirements = readRetirements(value["retirements"])
	if (retirements.kind === "refused") {
		return retirements
	}
	const externalCatalogs: ExternalCatalogsRead = Rec.has(value, "externalCatalogs")
		? readExternalCatalogs(value["externalCatalogs"])
		: { kind: "read", externalCatalogs: [] }
	if (externalCatalogs.kind === "refused") {
		return externalCatalogs
	}
	return {
		kind: "read",
		config: {
			modules: modules.modules,
			planAdvice,
			installer,
			retirements: retirements.retirements,
			externalCatalogs: externalCatalogs.externalCatalogs
		}
	}
}

/** A fault's text, naming the setting. */
export const faultText = (fault: ConfigFault): string => {
	switch (fault.kind) {
		case "noDefaultExport":
			return "the configuration has no default export"
		case "notAnObject":
			return "the configuration's default export is no plain object"
		case "unknownSetting":
			return `the configuration has no setting ${jsonString(fault.setting)}; its settings are ${Arr.join(allowedSettings, ", ")}`
		case "missingSetting":
			return `the configuration's setting ${fault.setting} is missing`
		case "malformedSetting":
			return `the configuration's setting ${fault.setting} is malformed: ${fault.detail}`
	}
}
