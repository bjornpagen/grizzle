/**
 * The imports a run's modules make of a module the run deletes (`--drop`) where a substitute stands for it
 * (`--substitute`): each is redirected to the substitute, under the name it stands as, so a module the codemod wrote
 * never imports a module that is gone. Within one package an import is relative; across packages it is the package's,
 * by an `exports` entry, added to the package's manifest where none names the substitute. An import of a v1 alias of a
 * layer (a role, `const Metis = Ops`) imports the layer itself, and every read of the alias reads it by its own name.
 */

import { existsSync, readFileSync } from "node:fs"
import { dirname, join, relative, sep } from "node:path"
import {
	isJsonMembers,
	type Json,
	type JsonMembers,
	jsonFileText,
	jsonValue
} from "@bjornpagen/grizzle-text/utf8"
import { regex } from "arkregex"
import {
	type AstNode,
	child,
	childList,
	childrenOf,
	identName,
	stringValue
} from "#scripts/codemod/ast.ts"
import { editsOf } from "#scripts/codemod/edits.ts"
import { tsString } from "#scripts/codemod/literal.ts"
import type { Outputs } from "#scripts/codemod/outputs.ts"
import { localSpecifier, resolveImport } from "#scripts/codemod/resolve.ts"
import type { Substitute } from "#scripts/codemod/schema-split.ts"
import type { ModuleTree } from "#scripts/codemod/syntax.ts"

const TS_SUFFIX = regex("\\.ts$", "u")
const LEADING_COMMA = regex("^\\s*,\\s*", "u")

/**
 * The nearest directory at or above `file`'s holding a package.json. An installed package (under node_modules, a store
 * other workspaces share by hard link) is never the tree's: the codemod reads no specifier of it and writes none of its
 * files.
 */
const packageRoot = (file: string): string | undefined => {
	if (file.split(sep).includes("node_modules")) {
		return undefined
	}
	for (let at = dirname(file); ; at = dirname(at)) {
		if (existsSync(join(at, "package.json"))) {
			return at
		}
		if (dirname(at) === at) {
			return undefined
		}
	}
}

/** A JSON value's members, none where it is no object. */
const membersOf = (value: Json | undefined): JsonMembers =>
	value !== undefined && isJsonMembers(value) ? value : {}

/** A JSON value's member, where it is an object that holds one. */
const memberOf = (value: Json | undefined, key: string): Json | undefined => membersOf(value)[key]

/**
 * The manifests a run's specifiers added an `exports` entry to, by path, held until the run writes them through its
 * output door (writeAddedExports): specifierOf itself writes nothing. Each run makes its own and threads it to every
 * specifierOf it calls, so no run sees another's entries.
 */
export type AddedExports = Map<string, JsonMembers>

/**
 * The specifier `importer` reads `target` by, by the repository's import rule: a `#` subpath import within one package
 * (localSpecifier), else the package's name and an `exports` entry (its own, where its `imports` map reaches no
 * file), added to `target`'s package in the run's `addedExports` where it needs one.
 */
export const specifierOf = (
	addedExports: AddedExports,
	importer: string,
	target: string
): string | undefined => {
	const root = packageRoot(target)
	if (root === undefined) {
		return undefined
	}
	const local = packageRoot(importer) === root ? localSpecifier(importer, target) : undefined
	if (local !== undefined) {
		return local
	}
	const manifestPath = join(root, "package.json")
	const manifest: JsonMembers =
		addedExports.get(manifestPath) ?? membersOf(jsonValue(readFileSync(manifestPath, "utf8")))
	const name = manifest["name"]
	const exported = membersOf(manifest["exports"])
	if (typeof name !== "string") {
		return undefined
	}
	const value = `./${relative(root, target)}`
	const found = Object.entries(exported).find(([, v]) => v === value)
	if (found !== undefined) {
		return `${name}${found[0].slice(1)}`
	}
	const key = `./${relative(join(root, "src"), target).replace(TS_SUFFIX, "")}`
	addedExports.set(manifestPath, {
		...manifest,
		exports: { ...exported, [key]: value }
	})
	return `${name}${key.slice(1)}`
}

/** Writes every manifest specifierOf added an export to, through `outputs`, which refuses any outside the run's trees. */
export const writeAddedExports = (addedExports: AddedExports, outputs: Outputs): void => {
	for (const [path, manifest] of addedExports) {
		outputs.write(path, jsonFileText(manifest))
	}
	addedExports.clear()
}

const EXPORTED_NAME = regex(
	"^export (?:declare )?(?:const|let|function\\*?|type|interface|class|enum|abstract class) ([A-Za-z_$][\\w$]*)",
	"gmu"
)
const EXPORT_LIST = regex("^export (?:type )?\\{([^}]*)\\}", "gmu")
const EXPORT_ALL = regex('^export \\* from "([^"]+)"', "gmu")
const AS_NAME = regex("(?:.*\\sas\\s)?([A-Za-z_$][\\w$]*)\\s*$", "u")

/** The names a module exports, by its text: declarations, export lists, and what each `export *` re-exports. */
const exportedNames = (file: string, seen: Set<string>): ReadonlySet<string> => {
	if (seen.has(file) || !existsSync(file)) {
		return new Set()
	}
	seen.add(file)
	const text = readFileSync(file, "utf8")
	return new Set([
		...[...text.matchAll(EXPORTED_NAME)].flatMap((m) => (m[1] === undefined ? [] : [m[1]])),
		...[...text.matchAll(EXPORT_LIST)].flatMap((m) =>
			(m[1] ?? "").split(",").flatMap((x) => {
				const name = AS_NAME.exec(x.trim())?.[1]
				return name === undefined ? [] : [name]
			})
		),
		...[...text.matchAll(EXPORT_ALL)].flatMap((m) => {
			const target = m[1] === undefined ? undefined : resolveImport(m[1], file)
			return target === undefined ? [] : [...exportedNames(target, seen)]
		})
	])
}

/**
 * The module a package states its schema in, beside `file` (`<m>.schema.ts`) or as the package's `./schema` export,
 * where the names a module imports from `file` stand there alone (`PLACE_MAX` of `@metis/vocabulary/schema`).
 */
const schemaHomes = (file: string): ReadonlyArray<string> => {
	const root = packageRoot(file)
	const sibling = file.replace(TS_SUFFIX, ".schema.ts")
	const manifest: Json | undefined =
		root === undefined ? undefined : jsonValue(readFileSync(join(root, "package.json"), "utf8"))
	const schema = memberOf(memberOf(manifest, "exports"), "./schema")
	return [
		...(existsSync(sibling) ? [sibling] : []),
		...(root !== undefined && typeof schema === "string" ? [join(root, schema)] : [])
	]
}

/** Each module's text with its imports of a substituted, deleted module redirected; only the modules it changes. */
export const redirectImports = (
	addedExports: AddedExports,
	trees: ReadonlyArray<ModuleTree>,
	dropped: ReadonlySet<string>,
	substitutes: ReadonlyMap<string, Substitute>,
	aliasOf: (
		file: string,
		local: string
	) => { readonly file: string; readonly binding: string } | undefined
): ReadonlyMap<string, string> => {
	const out = new Map<string, string>()
	for (const t of trees) {
		if (t.tree === undefined || dropped.has(t.file)) {
			continue
		}
		const ms = editsOf(t.text)
		for (const decl of childList(t.tree, "body")) {
			const source = child(decl, "source")
			const from = stringValue(source)
			const resolved = from === undefined ? undefined : resolveImport(from, t.file)
			const sub =
				resolved === undefined || !dropped.has(resolved) ? undefined : substitutes.get(resolved)
			const spec = sub === undefined ? undefined : specifierOf(addedExports, t.file, sub.file)
			if (
				decl.type === "ImportDeclaration" &&
				source !== undefined &&
				sub === undefined &&
				resolved !== undefined
			) {
				const there = exportedNames(resolved, new Set())
				const named = childList(decl, "specifiers").filter((x) => x.type === "ImportSpecifier")
				const missing = named.filter((x) => {
					const n = identName(child(x, "imported")) ?? stringValue(child(x, "imported"))
					return n !== undefined && !there.has(n)
				})
				const home = schemaHomes(resolved).find((h) => {
					const names = exportedNames(h, new Set())
					return missing.every((x) => names.has(identName(child(x, "imported")) ?? ""))
				})
				const homeSpec = home === undefined ? undefined : specifierOf(addedExports, t.file, home)
				if (missing.length > 0 && homeSpec !== undefined) {
					missing.forEach((x) => {
						const comma = t.text.slice(x.end).match(LEADING_COMMA)?.[0] ?? ""
						ms.overwrite(x.start, x.end + comma.length, "")
					})
					const moved = missing.map((x) => t.text.slice(x.start, x.end)).join(", ")
					ms.appendLeft(decl.end, `\nimport { ${moved} } from ${tsString(homeSpec)}`)
					if (
						missing.length === named.length &&
						named.length === childList(decl, "specifiers").length
					) {
						ms.overwrite(decl.start, decl.end, "")
					}
				}
			}
			if (
				decl.type !== "ImportDeclaration" ||
				source === undefined ||
				sub === undefined ||
				spec === undefined
			) {
				continue
			}
			ms.overwrite(source.start, source.end, tsString(spec))
			for (const s of childList(decl, "specifiers")) {
				const imported = child(s, "imported")
				const was = identName(imported) ?? stringValue(imported)
				const now = was === undefined ? undefined : sub.names.get(was)
				const local = identName(child(s, "local"))
				if (imported !== undefined && now !== undefined && local !== undefined) {
					ms.overwrite(s.start, s.end, now === local ? now : `${now} as ${local}`)
				}
			}
		}
		const renames = new Map<string, string>()
		const added: Array<string> = []
		for (const decl of childList(t.tree, "body")) {
			const specifiers = decl.type === "ImportDeclaration" ? childList(decl, "specifiers") : []
			const aliases = specifiers.flatMap((sp) => {
				const local = identName(child(sp, "local"))
				const target =
					sp.type !== "ImportSpecifier" || local === undefined ? undefined : aliasOf(t.file, local)
				const spec =
					target === undefined ? undefined : specifierOf(addedExports, t.file, target.file)
				return local === undefined || target === undefined || spec === undefined
					? []
					: [{ sp, local, target, spec }]
			})
			if (aliases.length === 0) {
				continue
			}
			if (aliases.length === specifiers.length) {
				ms.overwrite(decl.start, decl.end, "")
			} else {
				aliases.forEach(({ sp }) => {
					const comma = t.text.slice(sp.end).match(LEADING_COMMA)?.[0] ?? ""
					ms.overwrite(sp.start, sp.end + comma.length, "")
				})
			}
			aliases.forEach(({ local, target, spec }) => {
				renames.set(local, target.binding)
				added.push(`import { ${target.binding} } from ${tsString(spec)}`)
			})
		}
		if (renames.size > 0) {
			const walk = (n: AstNode, parent: AstNode | undefined): void => {
				const name = n.type === "Identifier" ? identName(n) : undefined
				const isKey =
					parent?.type === "Property" &&
					child(parent, "key") === n &&
					Reflect.get(parent, "shorthand") !== true
				const isMember =
					parent?.type === "MemberExpression" &&
					child(parent, "property") === n &&
					Reflect.get(parent, "computed") === false
				const to = name === undefined ? undefined : renames.get(name)
				if (to !== undefined && !isKey && !isMember && parent?.type !== "ImportSpecifier") {
					ms.overwrite(n.start, n.end, to)
				}
				childrenOf(n).forEach((c) => walk(c, n))
			}
			childList(t.tree, "body")
				.filter((x) => x.type !== "ImportDeclaration")
				.forEach((x) => walk(x, undefined))
			const lastImport = childList(t.tree, "body")
				.filter((x) => x.type === "ImportDeclaration")
				.at(-1)
			ms.appendLeft(lastImport?.end ?? 0, `\n${[...new Set(added)].join("\n")}`)
		}
		if (ms.hasChanged()) {
			out.set(t.file, ms.toString())
		}
	}
	return out
}

const IDENTIFIER_CHARACTER = regex("[\\w$]", "u")

/** Whether `name` stands as a whole word in `text`. */
const mentions = (text: string, name: string): boolean => {
	for (let at = text.indexOf(name); at >= 0; at = text.indexOf(name, at + 1)) {
		const before = text[at - 1] ?? " "
		const after = text[at + name.length] ?? " "
		if (!IDENTIFIER_CHARACTER.test(before) && !IDENTIFIER_CHARACTER.test(after)) {
			return true
		}
	}
	return false
}

/**
 * Each module of Next's (one importing grizzle/schema or /run) with the named imports nothing in it reads any more
 * removed (a v1 clock's key, once its `g.clocked` is the program alone); only the modules it changes.
 */
export const pruneImports = (trees: ReadonlyArray<ModuleTree>): ReadonlyMap<string, string> => {
	const out = new Map<string, string>()
	for (const t of trees) {
		if (
			t.tree === undefined ||
			!(
				t.text.includes('"@bjornpagen/grizzle/schema"') ||
				t.text.includes('"@bjornpagen/grizzle/run"')
			)
		) {
			continue
		}
		const body = childList(t.tree, "body")
		const rest = body
			.filter((x) => x.type !== "ImportDeclaration")
			.map((x) => t.text.slice(x.start, x.end))
			.join("\n")
		const ms = editsOf(t.text)
		for (const decl of body.filter((x) => x.type === "ImportDeclaration")) {
			const specifiers = childList(decl, "specifiers")
			const named = specifiers.filter((x) => x.type === "ImportSpecifier")
			const unused = named.filter((x) => !mentions(rest, identName(child(x, "local")) ?? ""))
			if (unused.length === 0) {
				continue
			}
			if (unused.length === specifiers.length) {
				ms.overwrite(decl.start, decl.end, "")
				continue
			}
			unused.forEach((x) => {
				const comma = t.text.slice(x.end).match(LEADING_COMMA)?.[0] ?? ""
				ms.overwrite(x.start, x.end + comma.length, "")
			})
		}
		if (ms.hasChanged()) {
			out.set(t.file, ms.toString())
		}
	}
	return out
}
