/**
 * The configuration file, `grizzle.config.ts` by convention: its default export is a plain object of exactly these
 * settings, read by its own keys (a spread of another configuration reads the same), every one required:
 *
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
 *     import type * as g from "@bjornpagen/grizzle"
 *
 *     export default { modules: ["src/qti.schema.ts"] } satisfies g.Config
 *
 * - `modules`: the schema modules, each a `*.schema.ts` path inside the configuration's directory, at least one, each
 *   once. `grizzle generate` runs them, and only them.
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
 *   installation it names none of declares none. Stated, never defaulted (`[]` declares none).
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
 *
 * The configuration's directory is the project root: every path the command line reads or writes, and every path a
 * span or a generated file names, is from there. Its migrations are `migrations/` there, fixed, so the key of the
 * Turbo task that reads them is fixed too.
 */

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import { jsonString } from "@bjornpagen/grizzle-engine/protocol"
import { Array as Arr, Predicate, Record as Rec, String as Str } from "effect"

export interface Config {
	readonly modules: Arr.NonEmptyReadonlyArray<string>
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import { type Installer, jsonString, type PlanAdvice } from "@bjornpagen/grizzle-engine/protocol"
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

export interface Config {
	readonly modules: Arr.NonEmptyReadonlyArray<string>
	readonly planAdvice: PlanAdvice
	readonly installer: Installer
	readonly retirements: ReadonlyArray<Retirement>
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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
const settings: ReadonlyArray<keyof Config> = ["modules"]
=======
const settings: ReadonlyArray<keyof Config> = ["installer", "modules", "planAdvice", "retirements"]
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
const settings: ReadonlyArray<keyof Config> = ["installer", "modules", "planAdvice", "retirements"]
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
const settings: ReadonlyArray<keyof Config> = ["installer", "modules", "planAdvice", "retirements"]
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
const settings: ReadonlyArray<keyof Config> = ["installer", "modules", "planAdvice", "retirements"]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
		if (!Predicate.isString(m) || !isModulePath(m)) {
			return malformedModules(
				"each module is a *.schema.ts path inside the configuration's directory, outside migrations/, node_modules/ and hidden directories"
=======
		if (!Predicate.isString(m) || !isModuleEntry(m)) {
			return malformedModules(
				"each module is a *.schema.ts path inside the configuration's directory, outside migrations/, node_modules/ and hidden directories, or a scoped package specifier (@scope/name/subpath)"
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
		if (!Predicate.isString(m) || !isModuleEntry(m)) {
			return malformedModules(
				"each module is a *.schema.ts path inside the configuration's directory, outside migrations/, node_modules/ and hidden directories, or a scoped package specifier (@scope/name/subpath)"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
		if (!Predicate.isString(m) || !isModuleEntry(m)) {
			return malformedModules(
				"each module is a *.schema.ts path inside the configuration's directory, outside migrations/, node_modules/ and hidden directories, or a scoped package specifier (@scope/name/subpath)"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
		if (!Predicate.isString(m) || !isModuleEntry(m)) {
			return malformedModules(
				"each module is a *.schema.ts path inside the configuration's directory, outside migrations/, node_modules/ and hidden directories, or a scoped package specifier (@scope/name/subpath)"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	return { kind: "read", config: { modules: modules.modules } }
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
	return {
		kind: "read",
		config: {
			modules: modules.modules,
			planAdvice,
			installer,
			retirements: retirements.retirements
		}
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
