/**
 * Where an import of a consumer's module leads, as Node resolves it for these trees: a relative path, a `#` import of
 * the nearest package.json's `imports`, or a package under a `node_modules` above the module, through its `exports`
 * (the `import`, then `default`, then `types` condition; a `*` pattern standing for one path), each target a file
 * as written or with `.ts` or `/index.ts`. The codemod reads only TypeScript modules, so nothing else is tried.
 * Resolution follows symbolic links to the real file, as the module index keys modules by their real paths.
 */

import { existsSync, readFileSync, realpathSync, statSync } from "node:fs"
import { dirname, join } from "node:path"
import { regex } from "arkregex"

/**
 * A package subpath of a schema module (`@metis/media-copy/media-copy.schema`): one its package may not export yet, since
 * the split adds the export as it writes the module, read at the package's `src/` beside it, or the module it splits.
 */
const SCHEMA_SUBPATH = regex("\\.schema(\\.ts)?$", "u")
const TS_EXTENSION = regex("\\.ts$", "u")

const fileAt = (path: string): string | undefined =>
	[path, `${path}.ts`, join(path, "index.ts")]
		.filter((p) => existsSync(p) && statSync(p).isFile())
		.map((p) => realpathSync(p))[0]

/** A member of a JSON value, where it is an object. */
const member = (value: unknown, key: string): unknown =>
	typeof value === "object" && value !== null ? Reflect.get(value, key) : undefined

const jsonAt = (path: string): unknown => {
	const parsed: unknown = JSON.parse(readFileSync(path, "utf8"))
	return parsed
}

/** A map's target for `key`: an exact entry, or a `*` pattern's with the matched part put in. */
const targetIn = (map: unknown, key: string): string | undefined => {
	if (typeof map !== "object" || map === null) {
		return undefined
	}
	const pick = (t: unknown): string | undefined => {
		if (typeof t === "string") {
			return t
		}
		if (typeof t !== "object" || t === null) {
			return undefined
		}
		for (const condition of ["import", "default", "types"]) {
			const found = pick(Reflect.get(t, condition))
			if (found !== undefined) {
				return found
			}
		}
		return undefined
	}
	const exact = pick(Reflect.get(map, key))
	if (exact !== undefined) {
		return exact
	}
	for (const [pattern, target] of Object.entries(map)) {
		const star = pattern.indexOf("*")
		const t = pick(target)
		if (star < 0 || t === undefined) {
			continue
		}
		const head = pattern.slice(0, star)
		const tail = pattern.slice(star + 1)
		if (key.startsWith(head) && key.endsWith(tail) && key.length >= head.length + tail.length) {
			return t.replace("*", key.slice(head.length, key.length - tail.length))
		}
	}
	return undefined
}

/** The nearest directory at or above `dir` holding `name`, or none. */
const above = (dir: string, name: string): string | undefined => {
	for (let at = dir; ; at = dirname(at)) {
		if (existsSync(join(at, name))) {
			return at
		}
		if (dirname(at) === at) {
			return undefined
		}
	}
}

/**
 * The file `specifier` names from the module `from`, or none where it leads to no TypeScript module. Read `lenient`ly, a
 * schema module not written yet is the module it splits, and a package subpath no export names is the package's
 * `src/` module of that path (a hand port's manifest naming fewer exports than v1's did); read strictly, only what
 * exists and is exported resolves.
 */
const resolveWith = (specifier: string, from: string, lenient: boolean): string | undefined => {
	const dir = dirname(from)
	const unwritten = (path: string): string | undefined =>
		lenient && SCHEMA_SUBPATH.test(path) ? fileAt(path.replace(SCHEMA_SUBPATH, "")) : undefined
	if (specifier.startsWith("./") || specifier.startsWith("../")) {
		const path = join(dir, specifier)
		return fileAt(path) ?? unwritten(path)
	}
	if (specifier.startsWith("#")) {
		const root = above(dir, "package.json")
		const target =
			root === undefined
				? undefined
				: targetIn(member(jsonAt(join(root, "package.json")), "imports"), specifier)
		const path = root === undefined || target === undefined ? undefined : join(root, target)
		return path === undefined ? undefined : (fileAt(path) ?? unwritten(path))
	}
	const parts = specifier.split("/")
	const name = specifier.startsWith("@") ? parts.slice(0, 2).join("/") : (parts[0] ?? "")
	const sub = specifier.slice(name.length)
	for (let at = dir; ; at = dirname(at)) {
		const pkg = join(at, "node_modules", name)
		if (existsSync(join(pkg, "package.json"))) {
			const manifest = jsonAt(join(pkg, "package.json"))
			const exports = member(manifest, "exports")
			const target =
				exports === undefined
					? sub === ""
						? "index.ts"
						: `.${sub}`
					: typeof exports === "string"
						? sub === ""
							? exports
							: undefined
						: targetIn(exports, `.${sub}`)
			const schemaPath = join(pkg, "src", sub.replace(TS_EXTENSION, ""))
			const schemaModule =
				target === undefined && lenient ? (fileAt(schemaPath) ?? unwritten(schemaPath)) : undefined
			return target === undefined ? schemaModule : fileAt(join(pkg, target))
		}
		if (dirname(at) === at) {
			return undefined
		}
	}
}

/** The file `specifier` names from `from`, read leniently (resolveWith): what the codemod reads. */
export const resolveImport = (specifier: string, from: string): string | undefined =>
	resolveWith(specifier, from, true)

/** The file `specifier` names from `from`, read strictly: what a module of the published tree resolves. */
export const resolveExported = (specifier: string, from: string): string | undefined =>
	resolveWith(specifier, from, false)

/**
 * The specifier a module reads another module of its own package by (the repository's rule, devtools preset
 * RELATIVE_IMPORTS): a `#` subpath import its package's `imports` map names it by, or, between two schema modules of one
 * directory, `./<name>.schema.ts` (grizzle's GZ0010). None where the map names no pattern reaching it.
 */
export const localSpecifier = (importer: string, target: string): string | undefined => {
	if (
		dirname(importer) === dirname(target) &&
		importer.endsWith(".schema.ts") &&
		target.endsWith(".schema.ts")
	) {
		return `./${target.slice(dirname(target).length + 1)}`
	}
	const root = above(dirname(importer), "package.json")
	const imports =
		root === undefined ? undefined : member(jsonAt(join(root, "package.json")), "imports")
	if (root === undefined || typeof imports !== "object" || imports === null) {
		return undefined
	}
	const rel = `./${target.slice(root.length + 1)}`
	for (const [pattern, value] of Object.entries(imports)) {
		const star = pattern.indexOf("*")
		const v = typeof value === "string" ? value : undefined
		const vstar = v === undefined ? -1 : v.indexOf("*")
		if (star < 0 || v === undefined || vstar < 0) {
			continue
		}
		const head = v.slice(0, vstar)
		const tail = v.slice(vstar + 1)
		if (rel.startsWith(head) && rel.endsWith(tail) && rel.length >= head.length + tail.length) {
			return `${pattern.slice(0, star)}${rel.slice(head.length, rel.length - tail.length)}${pattern.slice(star + 1)}`
		}
	}
	return undefined
}
