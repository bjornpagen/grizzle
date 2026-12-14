/**
 * The configuration file, `grizzle.config.ts` by convention: its default export is a plain object, a record keyed by
 * installation, each entry a plain object of exactly these settings, every one required:
 *
 *     import type * as g from "@bjornpagen/grizzle"
 *
 *     export default { qti: { modules: ["src/qti.schema.ts"] } } satisfies g.Config
 *
 * - The key: the installation's declared key, `[a-z][a-z0-9]*`, at most 53 bytes, neither `pg` nor `grizzle`
 *   (@bjornpagen/grizzle-schema/installation), the name every other installation and the engine know it by. At least
 *   one installation.
 * - `modules`: the installation's schema modules, each a `*.schema.ts` path inside the configuration's directory, at
 *   least one, each once, and no module listed by two installations. `grizzle generate` runs them, and only them, each
 *   installation's on their own; together they declare exactly one root schema layer.
 *
 * The configuration's directory is the project root: every path the command line reads or writes, and every path a
 * span or a generated file names, is from there. Its migrations are `migrations/` there, fixed, so the key of the
 * Turbo task that reads them is fixed too.
 */

import { jsonString } from "@bjornpagen/grizzle-engine/protocol"
import { type InstallationKey, readInstallationKey } from "@bjornpagen/grizzle-schema/installation"
import { Array as Arr, Predicate, Record as Rec, String as Str } from "effect"

/** The configuration as an author writes it: each installation's settings by its key. */
export type Config = Readonly<Record<string, InstallationSettings>>

/** One installation's settings. */
export interface InstallationSettings {
	readonly modules: Arr.NonEmptyReadonlyArray<string>
}

/** One installation as the configuration declares it: its admitted key and its schema modules. */
export interface Installation {
	readonly key: InstallationKey
	readonly modules: Arr.NonEmptyReadonlyArray<string>
}

/** The configuration read: every installation, in the order of their keys' code points. */
export interface ReadConfig {
	readonly installations: Arr.NonEmptyReadonlyArray<Installation>
}

/** What is wrong with a configuration's default export, naming the installation and the setting. */
export type ConfigFault =
	| { readonly kind: "noDefaultExport" }
	| { readonly kind: "notAnObject" }
	| { readonly kind: "noInstallation" }
	| { readonly kind: "malformedKey"; readonly key: string; readonly detail: string }
	| { readonly kind: "installationNotAnObject"; readonly installation: string }
	| { readonly kind: "unknownSetting"; readonly installation: string; readonly setting: string }
	| {
			readonly kind: "missingSetting"
			readonly installation: string
			readonly setting: keyof InstallationSettings
	  }
	| {
			readonly kind: "malformedSetting"
			readonly installation: string
			readonly setting: keyof InstallationSettings
			readonly detail: string
	  }
	| {
			readonly kind: "sharedModule"
			readonly module: string
			readonly installations: readonly [string, string]
	  }

export type ConfigRead =
	| { readonly kind: "read"; readonly config: ReadConfig }
	| { readonly kind: "refused"; readonly fault: ConfigFault }

const settings: ReadonlyArray<keyof InstallationSettings> = ["modules"]

const refused = (fault: ConfigFault): ConfigRead => ({ kind: "refused", fault })

const isRecord = (v: unknown): v is Readonly<Record<string, unknown>> =>
	Predicate.isObject(v) && !Arr.isArray(v)

/** A path inside the project root: relative, `/`-separated, every segment a name (none zero-length, `.` or `..`). */
const isInsidePath = (path: string): boolean =>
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

type ModulesRead =
	| { readonly kind: "read"; readonly modules: InstallationSettings["modules"] }
	| { readonly kind: "refused"; readonly fault: ConfigFault }

const readModules = (installation: string, v: unknown): ModulesRead => {
	const malformed = (detail: string): ModulesRead => ({
		kind: "refused",
		fault: { kind: "malformedSetting", installation, setting: "modules", detail }
	})
	if (!Arr.isArray(v)) {
		return malformed("not an array of paths")
	}
	const seen = new Set<string>()
	for (const m of v) {
		if (!Predicate.isString(m) || !isModulePath(m)) {
			return malformed(
				"each module is a *.schema.ts path inside the configuration's directory, outside migrations/, node_modules/ and hidden directories"
			)
		}
		if (seen.has(m)) {
			return malformed(`${jsonString(m)} is listed twice`)
		}
		seen.add(m)
	}
	const modules = Arr.fromIterable(seen)
	return Arr.isArrayNonEmpty(modules) ? { kind: "read", modules } : malformed("no schema module")
}

type InstallationRead =
	| { readonly kind: "read"; readonly installation: Installation }
	| { readonly kind: "refused"; readonly fault: ConfigFault }

/** One entry of the record: its key admitted, its value a plain object of exactly the settings. */
const readInstallation = (key: string, value: unknown): InstallationRead => {
	const admitted = readInstallationKey(key)
	if (admitted.kind === "refused") {
		return {
			kind: "refused",
			fault: { kind: "malformedKey", key, detail: `${admitted.code} ${admitted.message}` }
		}
	}
	if (!isRecord(value)) {
		return { kind: "refused", fault: { kind: "installationNotAnObject", installation: key } }
	}
	const [unknownSetting] = Arr.filter(
		Rec.keys(value),
		(s) => !Arr.some(settings, (known) => known === s)
	)
	if (unknownSetting !== undefined) {
		return {
			kind: "refused",
			fault: { kind: "unknownSetting", installation: key, setting: unknownSetting }
		}
	}
	const [missing] = Arr.filter(settings, (s) => !Rec.has(value, s))
	if (missing !== undefined) {
		return {
			kind: "refused",
			fault: { kind: "missingSetting", installation: key, setting: missing }
		}
	}
	const modules = readModules(key, value["modules"])
	return modules.kind === "refused"
		? modules
		: { kind: "read", installation: { key: admitted.key, modules: modules.modules } }
}

/** Reads a configuration module's namespace: its default export, checked installation by installation. */
export const readConfig = (namespace: unknown): ConfigRead => {
	if (!isRecord(namespace) || !Rec.has(namespace, "default")) {
		return refused({ kind: "noDefaultExport" })
	}
	const value = namespace["default"]
	if (!isRecord(value)) {
		return refused({ kind: "notAnObject" })
	}
	const installations: Array<Installation> = []
	const listedBy = new Map<string, string>()
	for (const key of Arr.sort(Rec.keys(value), Str.Order)) {
		const read = readInstallation(key, value[key])
		if (read.kind === "refused") {
			return read
		}
		for (const m of read.installation.modules) {
			const other = listedBy.get(m)
			if (other !== undefined) {
				return refused({ kind: "sharedModule", module: m, installations: [other, key] })
			}
			listedBy.set(m, key)
		}
		installations.push(read.installation)
	}
	return Arr.isArrayNonEmpty(installations)
		? { kind: "read", config: { installations } }
		: refused({ kind: "noInstallation" })
}

/** A fault's text, naming the installation and the setting. */
export const faultText = (fault: ConfigFault): string => {
	switch (fault.kind) {
		case "noDefaultExport":
			return "the configuration has no default export"
		case "notAnObject":
			return "the configuration's default export is no plain object"
		case "noInstallation":
			return "the configuration declares no installation"
		case "malformedKey":
			return `the configuration's installation ${jsonString(fault.key)} is malformed: ${fault.detail}`
		case "installationNotAnObject":
			return `the configuration's installation ${fault.installation} is no plain object`
		case "unknownSetting":
			return `the configuration's installation ${fault.installation} has no setting ${jsonString(fault.setting)}; its settings are ${Arr.join(settings, ", ")}`
		case "missingSetting":
			return `the configuration's installation ${fault.installation} is missing its setting ${fault.setting}`
		case "malformedSetting":
			return `the configuration's installation ${fault.installation}'s setting ${fault.setting} is malformed: ${fault.detail}`
		case "sharedModule":
			return `the schema module ${jsonString(fault.module)} is listed by two installations, ${fault.installations[0]} and ${fault.installations[1]}`
	}
}
