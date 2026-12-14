/**
 * Where an import of a consumer's module leads, as Node resolves it for these trees: a relative path, a `#` import of
 * the nearest package.json's `imports`, or a package under a `node_modules` above the module, through its `exports`
 * (the `import`, then `default`, then `types` condition; a `*` pattern standing for one path), each target a file
 * as written or with `.ts` or `/index.ts`. The codemod reads only TypeScript modules, so nothing else is tried.
 * Resolution follows symbolic links to the real file, as the module index keys modules by their real paths.
 */

import { existsSync, readFileSync, realpathSync, statSync } from "node:fs"
import { dirname, join } from "node:path"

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

/** The file `specifier` names from the module `from`, or none where it leads to no TypeScript module. */
export const resolveImport = (specifier: string, from: string): string | undefined => {
	const dir = dirname(from)
	if (specifier.startsWith("./") || specifier.startsWith("../")) {
		return fileAt(join(dir, specifier))
	}
	if (specifier.startsWith("#")) {
		const root = above(dir, "package.json")
		const target =
			root === undefined
				? undefined
				: targetIn(member(jsonAt(join(root, "package.json")), "imports"), specifier)
		return root === undefined || target === undefined ? undefined : fileAt(join(root, target))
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
			return target === undefined ? undefined : fileAt(join(pkg, target))
		}
		if (dirname(at) === at) {
			return undefined
		}
	}
}
