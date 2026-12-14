/**
 * The level-generic libraries a consumer instantiates (qti-pie's ledger: `sittingReadsOf(Delivery)`), specialized per
 * level actually used (the lead's ruling, pattern 1): before the rewrite, every call of a library function on a level
 * becomes a reference to a declaration of a new module beside its consumer (`<consumer dir>/ledger.<level>.ts`), the
 * library function's body with the level in place of its parameter, named `<level><Function>`. A local the body
 * declares becomes a top-level declaration of that module (`<level><Function><Local>`); a record of programs or factories
 * the function returns becomes a record of those declarations, and a member of it read in another specialized body
 * becomes the declaration itself, so a child an attachment names stands at the top level. What a body reads of its
 * library module the library exports and the new module imports; the library never imports the consumer.
 *
 * Only the shapes the ledger is written in are taken: a function of one parameter, its body an expression or a block
 * of `const` declarations and one return. A call of any other shape stays as it is, for the rewrite to gap.
 */

import { dirname, join, relative } from "node:path"
import {
	type AstNode,
	bare,
	child,
	childList,
	childrenOf,
	identName,
	memberName,
	stringValue
} from "#scripts/codemod/ast.ts"
import { editsOf } from "#scripts/codemod/edits.ts"
import { resolveImport } from "#scripts/codemod/resolve.ts"
import type { ModuleTree } from "#scripts/codemod/syntax.ts"

/** What specialization changes: each module's new text, by its path, the new modules among them. */
export interface Specialized {
	readonly texts: ReadonlyMap<string, string>
}

interface Library {
	readonly file: string
	readonly text: string
	readonly bindings: ReadonlyMap<string, { readonly statement: AstNode; readonly init: AstNode }>
	readonly imports: ReadonlyMap<string, ImportOf>
	readonly parents: ReadonlyMap<AstNode, AstNode>
}

interface ImportOf {
	readonly specifier: string
	readonly imported: string
	readonly namespace: boolean
	readonly resolved: string | undefined
}

/** A specialized function: a value declaration, or a record of declarations by field. */
type Spec =
	| { readonly kind: "value"; readonly name: string }
	| { readonly kind: "record"; readonly name: string; readonly fields: ReadonlyMap<string, string> }

const upper = (s: string): string => `${s.slice(0, 1).toUpperCase()}${s.slice(1)}`
const lower = (s: string): string => `${s.slice(0, 1).toLowerCase()}${s.slice(1)}`

/** The names a binding pattern binds. */
const patternNames = (p: AstNode | undefined): ReadonlyArray<string> => {
	const name = identName(p)
	if (name !== undefined || p === undefined) {
		return name === undefined ? [] : [name]
	}
	if (p.type === "ObjectPattern") {
		return childList(p, "properties").flatMap((q) =>
			patternNames(q.type === "RestElement" ? child(q, "argument") : child(q, "value"))
		)
	}
	if (p.type === "ArrayPattern") {
		return childList(p, "elements").flatMap(patternNames)
	}
	return p.type === "AssignmentPattern"
		? patternNames(child(p, "left"))
		: p.type === "RestElement"
			? patternNames(child(p, "argument"))
			: []
}

/** Every name declared anywhere inside a node: its own parameters and declarations, which shadow the library's. */
const declaredIn = (n: AstNode): ReadonlySet<string> => {
	const out = new Set<string>()
	const walk = (x: AstNode): void => {
		if (x.type === "VariableDeclarator") {
			patternNames(child(x, "id")).forEach((v) => out.add(v))
		}
		if (x.type === "ArrowFunctionExpression" || x.type === "FunctionExpression") {
			childList(x, "params").forEach((p) => patternNames(p).forEach((v) => out.add(v)))
		}
		childrenOf(x).forEach(walk)
	}
	walk(n)
	return out
}

const parentsOf = (tree: AstNode): ReadonlyMap<AstNode, AstNode> => {
	const map = new Map<AstNode, AstNode>()
	const walk = (n: AstNode): void => {
		for (const c of childrenOf(n)) {
			map.set(c, n)
			walk(c)
		}
	}
	walk(tree)
	return map
}

/** Whether an identifier stands where it is read (not a property's name, a member's, nor a binding). */
const isReference = (n: AstNode, parents: ReadonlyMap<AstNode, AstNode>): boolean => {
	const p = parents.get(n)
	if (p === undefined) {
		return false
	}
	if (
		p.type === "MemberExpression" &&
		child(p, "property") === n &&
		Reflect.get(p, "computed") === false
	) {
		return false
	}
	if (p.type === "Property" && child(p, "key") === n && child(p, "value") !== n) {
		return false
	}
	if (p.type === "Property" && parents.get(p)?.type === "ObjectPattern") {
		return false
	}
	return (
		!(p.type === "VariableDeclarator" && child(p, "id") === n) &&
		!p.type.startsWith("Import") &&
		![
			"ArrayPattern",
			"AssignmentPattern",
			"RestElement",
			"ArrowFunctionExpression",
			"FunctionExpression"
		].includes(p.type)
	)
}

const libraryOf = (t: ModuleTree): Library | undefined => {
	const tree = t.tree
	if (tree === undefined) {
		return undefined
	}
	const bindings = new Map<string, { readonly statement: AstNode; readonly init: AstNode }>()
	const imports = new Map<string, ImportOf>()
	for (const stmt of childList(tree, "body")) {
		if (stmt.type === "ImportDeclaration") {
			const specifier = stringValue(child(stmt, "source"))
			if (specifier === undefined) {
				continue
			}
			const resolved = resolveImport(specifier, t.file)
			for (const s of childList(stmt, "specifiers")) {
				const local = identName(child(s, "local"))
				const imported = child(s, "imported")
				if (local !== undefined) {
					imports.set(local, {
						specifier,
						imported: identName(imported) ?? stringValue(imported) ?? local,
						namespace: s.type === "ImportNamespaceSpecifier",
						resolved
					})
				}
			}
			continue
		}
		const declaration = stmt.type === "ExportNamedDeclaration" ? child(stmt, "declaration") : stmt
		for (const d of declaration?.type === "VariableDeclaration"
			? childList(declaration, "declarations")
			: []) {
			const id = identName(child(d, "id"))
			const init = child(d, "init")
			if (id !== undefined && init !== undefined) {
				bindings.set(id, { statement: stmt, init })
			}
		}
	}
	return { file: t.file, text: t.text, bindings, imports, parents: parentsOf(tree) }
}

/** The library function a call on a level is, where its shape is taken: one parameter, a body of consts and a return. */
const levelFunction = (
	lib: Library,
	name: string
): { readonly param: string; readonly fn: AstNode } | undefined => {
	const fn = bare(lib.bindings.get(name)?.init)
	const params = fn === undefined ? [] : childList(fn, "params")
	const param = identName(params[0])
	return fn?.type === "ArrowFunctionExpression" && params.length === 1 && param !== undefined
		? { param, fn }
		: undefined
}

/** Specializes every call of a library function on a level the rewritten modules make. */
export const specializeLevels = (
	trees: ReadonlyArray<ModuleTree>,
	rewritten: ReadonlySet<string>,
	isLibrary: (file: string) => boolean
): Specialized => {
	const libraries = new Map<string, Library>()
	for (const t of trees) {
		const lib = isLibrary(t.file) ? libraryOf(t) : undefined
		if (lib !== undefined) {
			libraries.set(t.file, lib)
		}
	}
	const texts = new Map<string, string>()
	/** Per output module: its declarations, its imports by line, and the library exports it needs. */
	const outputs = new Map<
		string,
		{ readonly declarations: Array<string>; readonly imports: Set<string> }
	>()
	const exportsNeeded = new Map<string, Set<string>>()
	const specs = new Map<string, Spec | "failed">()
	/** Each output's declared names, so two declarations never take one. */
	const taken = new Map<string, Set<string>>()
	const fresh = (out: string, base: string): string => {
		const names = taken.get(out) ?? new Set<string>()
		taken.set(out, names)
		const name = names.has(base)
			? `${base}${String(Array.from({ length: names.size + 1 }, (_, i) => i + 2).find((i) => !names.has(`${base}${String(i)}`)) ?? 0)}`
			: base
		names.add(name)
		return name
	}
	/** The level function `name` read in `lib` is: its own, or one it imports from another library module. */
	const functionAt = (
		lib: Library,
		name: string
	): { readonly lib: Library; readonly name: string } | undefined => {
		if (levelFunction(lib, name) !== undefined) {
			return { lib, name }
		}
		const i = lib.imports.get(name)
		const from =
			i === undefined || i.namespace || i.resolved === undefined
				? undefined
				: libraries.get(i.resolved)
		return from === undefined || i === undefined || levelFunction(from, i.imported) === undefined
			? undefined
			: { lib: from, name: i.imported }
	}
	/** The level function a call of one argument, the level, calls. */
	const levelCall = (
		lib: Library,
		x: AstNode | undefined,
		param: string
	): { readonly lib: Library; readonly name: string } | undefined => {
		const callee = x?.type === "CallExpression" ? identName(child(x, "callee")) : undefined
		const args = x?.type === "CallExpression" ? childList(x, "arguments") : []
		return callee !== undefined && args.length === 1 && identName(args[0]) === param
			? functionAt(lib, callee)
			: undefined
	}

	/** A library-relative import specifier: a library file as its package exports it. */
	const specifierFor = (lib: Library, i: ImportOf): string => {
		if (!i.specifier.startsWith(".") && !i.specifier.startsWith("#")) {
			return i.specifier
		}
		const root = libraryRoot(lib.file)
		return i.resolved === undefined || root === undefined
			? i.specifier
			: `@qti-pie/ledger/${relative(root, i.resolved)}`
	}
	const libraryRoot = (file: string): string | undefined => {
		const at = file.indexOf("/qti-pie/packages/ledger/src/")
		return at < 0 ? undefined : `${file.slice(0, at)}/qti-pie/packages/ledger/src`
	}

	/**
	 * Specializes `name` of `lib` on `level` (its text in the output module), emitting into `out`: the declaration, and
	 * each local; or "failed" where its shape is not taken.
	 */
	const specialize = (lib: Library, name: string, level: string, out: string): Spec | "failed" => {
		const key = `${lib.file}\u0000${name}\u0000${level}\u0000${out}`
		const had = specs.get(key)
		if (had !== undefined) {
			return had
		}
		specs.set(key, "failed")
		const shape = levelFunction(lib, name)
		const root = libraryRoot(lib.file)
		const output = outputs.get(out)
		if (shape === undefined || root === undefined || output === undefined) {
			return "failed"
		}
		const specName = fresh(out, `${lower(level)}${upper(name)}`)
		const body = child(shape.fn, "body")
		const statements = body?.type === "BlockStatement" ? childList(body, "body") : []
		const last = statements.at(-1)
		const returned =
			body?.type === "BlockStatement"
				? last?.type === "ReturnStatement"
					? child(last, "argument")
					: undefined
				: body
		if (body === undefined || returned === undefined) {
			return "failed"
		}
		/** This function's declarations, the module's once all of them are taken. */
		const mine: Array<string> = []
		/** Each local the body declares: the text it becomes (a declaration's name, or a spec's). */
		const locals = new Map<string, string>()
		const records = new Map<string, ReadonlyMap<string, string>>()
		/** Rewrites a node of the body to the output's text: the level, the locals, the library's own names. */
		const textOf = (n: AstNode): string | undefined => {
			const ms = editsOf(lib.text)
			const shadowed = declaredIn(n)
			/** Rewrites x; false where a record's member or a level call in it is not taken. */
			const walk = (x: AstNode): boolean => {
				const object = x.type === "MemberExpression" ? identName(child(x, "object")) : undefined
				const field = memberName(x)
				const record =
					object === undefined || shadowed.has(object) ? undefined : records.get(object)
				if (record !== undefined && field !== undefined) {
					const target = record.get(field)
					if (target === undefined) {
						return false
					}
					ms.overwrite(x.start, x.end, target)
					return true
				}
				const call = levelCall(lib, x, shape.param)
				const callee = x.type === "CallExpression" ? identName(child(x, "callee")) : undefined
				if (call !== undefined && callee !== undefined && !shadowed.has(callee)) {
					const inner = specialize(call.lib, call.name, level, out)
					if (inner === "failed") {
						return false
					}
					ms.overwrite(x.start, x.end, inner.name)
					return true
				}
				const id = x.type === "Identifier" ? identName(x) : undefined
				if (id !== undefined && isReference(x, lib.parents) && !shadowed.has(id)) {
					const p = lib.parents.get(x)
					const shorthand = p?.type === "Property" && Reflect.get(p, "shorthand") === true
					const replaced = id === shape.param ? level : (locals.get(id) ?? fromLibrary(id))
					if (replaced !== undefined && replaced !== id) {
						ms.overwrite(x.start, x.end, shorthand ? `${id}: ${replaced}` : replaced)
					}
					return true
				}
				return childrenOf(x).every(walk)
			}
			return walk(n) ? ms.slice(n.start, n.end) : undefined
		}
		/** A name the body reads of its library module: imported into the output, exported by the library. */
		const fromLibrary = (id: string): string | undefined => {
			const i = lib.imports.get(id)
			if (i !== undefined) {
				output.imports.add(
					i.namespace
						? `import * as ${id} from ${JSON.stringify(specifierFor(lib, i))}`
						: `import { ${i.imported === id ? id : `${i.imported} as ${id}`} } from ${JSON.stringify(specifierFor(lib, i))}`
				)
				return id
			}
			if (lib.bindings.has(id) && functionAt(lib, id) === undefined) {
				exportsNeeded.set(lib.file, (exportsNeeded.get(lib.file) ?? new Set()).add(id))
				output.imports.add(
					`import { ${id} } from ${JSON.stringify(`@qti-pie/ledger/${relative(root, lib.file)}`)}`
				)
				return id
			}
			return undefined
		}
		for (const stmt of statements.slice(0, -1)) {
			const declarators =
				stmt.type === "VariableDeclaration" ? childList(stmt, "declarations") : undefined
			if (declarators === undefined) {
				return "failed"
			}
			for (const d of declarators) {
				const id = child(d, "id")
				const init = child(d, "init")
				const call = levelCall(lib, init, shape.param)
				const local = identName(id)
				const inner = call === undefined ? undefined : specialize(call.lib, call.name, level, out)
				if (inner === "failed") {
					return "failed"
				}
				if (local !== undefined && inner !== undefined) {
					locals.set(local, inner.name)
					if (inner.kind === "record") {
						records.set(local, inner.fields)
					}
					continue
				}
				if (inner?.kind === "record" && id?.type === "ObjectPattern") {
					for (const p of childList(id, "properties")) {
						const k = identName(child(p, "key")) ?? stringValue(child(p, "key"))
						const v = identName(child(p, "value"))
						const target = k === undefined ? undefined : inner.fields.get(k)
						if (p.type !== "Property" || v === undefined || target === undefined) {
							return "failed"
						}
						locals.set(v, target)
					}
					continue
				}
				const text = init === undefined ? undefined : textOf(init)
				if (text === undefined || id === undefined) {
					return "failed"
				}
				if (local !== undefined) {
					const declared = fresh(out, `${specName}${upper(local)}`)
					locals.set(local, declared)
					mine.push(`export const ${declared} = ${text}`)
					continue
				}
				if (
					id.type !== "ObjectPattern" ||
					childList(id, "properties").some((p) => identName(child(p, "value")) === undefined)
				) {
					return "failed"
				}
				const keyed = childList(id, "properties").map((p) => {
					const k = identName(child(p, "key")) ?? stringValue(child(p, "key")) ?? ""
					const v = identName(child(p, "value")) ?? k
					const declared = fresh(out, `${specName}${upper(v)}`)
					locals.set(v, declared)
					return `${k}: ${declared}`
				})
				mine.push(`const { ${keyed.join(", ")} } = ${text}`)
			}
		}
		const result = bare(returned)
		if (result?.type === "ObjectExpression") {
			const fields = new Map<string, string>()
			for (const p of childList(result, "properties")) {
				const k = identName(child(p, "key")) ?? stringValue(child(p, "key"))
				const v = child(p, "value")
				const local = identName(v)
				if (p.type !== "Property" || k === undefined || v === undefined) {
					return "failed"
				}
				if (local !== undefined && locals.has(local)) {
					fields.set(k, locals.get(local) ?? local)
					continue
				}
				const text = textOf(v)
				if (text === undefined) {
					return "failed"
				}
				const declared = fresh(out, `${specName}${upper(k)}`)
				mine.push(`export const ${declared} = ${text}`)
				fields.set(k, declared)
			}
			mine.push(
				`export const ${specName} = { ${[...fields].map(([k, v]) => (k === v ? k : `${k}: ${v}`)).join(", ")} }`
			)
			const spec: Spec = { kind: "record", name: specName, fields }
			specs.set(key, spec)
			mine.forEach((d) => output.declarations.push(d))
			return spec
		}
		const text = textOf(returned)
		if (text === undefined) {
			return "failed"
		}
		mine.push(`export const ${specName} = ${text}`)
		const spec: Spec = { kind: "value", name: specName }
		specs.set(key, spec)
		mine.forEach((d) => output.declarations.push(d))
		return spec
	}

	for (const t of trees) {
		if (!rewritten.has(t.file) || t.tree === undefined || isLibrary(t.file)) {
			continue
		}
		const consumer = libraryOf(t)
		if (consumer === undefined) {
			continue
		}
		const ms = editsOf(t.text)
		const added = new Set<string>()
		const walk = (n: AstNode): void => {
			const callee = n.type === "CallExpression" ? identName(child(n, "callee")) : undefined
			const args = n.type === "CallExpression" ? childList(n, "arguments") : []
			const level = identName(args[0])
			const fnImport = callee === undefined ? undefined : consumer.imports.get(callee)
			const levelImport = level === undefined ? undefined : consumer.imports.get(level)
			const lib = fnImport?.resolved === undefined ? undefined : libraries.get(fnImport.resolved)
			const target =
				lib === undefined || fnImport === undefined ? undefined : functionAt(lib, fnImport.imported)
			if (
				level !== undefined &&
				args.length === 1 &&
				levelImport !== undefined &&
				target !== undefined
			) {
				const outFile = join(dirname(t.file), `ledger.${lower(level)}.ts`)
				if (!outputs.has(outFile)) {
					outputs.set(outFile, {
						declarations: [],
						imports: new Set([
							`import * as g from "@bjornpagen/grizzle"`,
							`import { ${levelImport.imported === level ? level : `${levelImport.imported} as ${level}`} } from ${JSON.stringify(levelImport.specifier)}`
						])
					})
				}
				const spec = specialize(target.lib, target.name, level, outFile)
				if (spec !== "failed") {
					ms.overwrite(n.start, n.end, spec.name)
					if (!added.has(spec.name)) {
						added.add(spec.name)
						const last = childList(t.tree ?? n, "body")
							.filter((d) => d.type === "ImportDeclaration")
							.at(-1)
						const path = relative(dirname(t.file), outFile)
						ms.appendLeft(
							last?.end ?? 0,
							`\nimport { ${spec.name} } from ${JSON.stringify(path.startsWith(".") ? path : `./${path}`)}`
						)
					}
					return
				}
			}
			childrenOf(n).forEach(walk)
		}
		walk(t.tree)
		if (ms.hasChanged()) {
			texts.set(t.file, ms.toString())
		}
	}
	for (const [file, names] of exportsNeeded) {
		const lib = libraries.get(file)
		if (lib === undefined) {
			continue
		}
		const ms = editsOf(lib.text)
		for (const name of names) {
			const statement = lib.bindings.get(name)?.statement
			if (statement !== undefined && statement.type !== "ExportNamedDeclaration") {
				ms.appendLeft(statement.start, "export ")
			}
		}
		texts.set(file, ms.toString())
	}
	for (const [file, out] of outputs) {
		if (out.declarations.length > 0) {
			texts.set(file, [...out.imports, "", ...out.declarations.map((d) => `${d}\n`)].join("\n"))
		}
	}
	return { texts }
}

/**
 * Each module-local query start a module names (`const over = () => g.query(Compiles)`), written out at every call
 * (`over().rule(...)` is `g.query(Compiles).rule(...)`), so each read is a query chain the rewrite names by its
 * binding; the helper's declaration goes once no call is left. A start the module exports stays declared beside.
 */
export const inlineQueryStarts = (
	trees: ReadonlyArray<ModuleTree>,
	rewritten: ReadonlySet<string>
): ReadonlyMap<string, string> => {
	const texts = new Map<string, string>()
	for (const t of trees) {
		const tree = t.tree
		if (tree === undefined || !rewritten.has(t.file)) {
			continue
		}
		const grizzle = childList(tree, "body").flatMap((s) =>
			s.type === "ImportDeclaration" && stringValue(child(s, "source")) === "@bjornpagen/grizzle"
				? childList(s, "specifiers").flatMap((x) =>
						x.type === "ImportNamespaceSpecifier" ? [identName(child(x, "local")) ?? ""] : []
					)
				: []
		)
		const starts = new Map<
			string,
			{ readonly statement: AstNode; readonly body: string; readonly exported: boolean }
		>()
		/** Each module-local read factory (`const useUnder = (gate) => g.query(L).rule(...)`): its parameters and body. */
		const factories = new Map<
			string,
			{
				readonly statement: AstNode
				readonly params: ReadonlyArray<string>
				readonly body: AstNode
				readonly exported: boolean
			}
		>()
		const chainRoot = (n: AstNode | undefined): AstNode | undefined => {
			let at = n
			while (at?.type === "CallExpression") {
				const callee = child(at, "callee")
				const object = callee?.type === "MemberExpression" ? child(callee, "object") : undefined
				if (object?.type !== "CallExpression") {
					return at
				}
				at = object
			}
			return at
		}
		for (const stmt of childList(tree, "body")) {
			const declaration = stmt.type === "ExportNamedDeclaration" ? child(stmt, "declaration") : stmt
			const declarators =
				declaration?.type === "VariableDeclaration" ? childList(declaration, "declarations") : []
			const [d] = declarators
			if (d === undefined || declarators.length !== 1) {
				continue
			}
			const name = identName(child(d, "id"))
			const fn = bare(child(d, "init"))
			const body = fn?.type === "ArrowFunctionExpression" ? bare(child(fn, "body")) : undefined
			const callee = body?.type === "CallExpression" ? child(body, "callee") : undefined
			const ns =
				callee?.type === "MemberExpression" ? identName(child(callee, "object")) : undefined
			if (
				name !== undefined &&
				fn !== undefined &&
				body !== undefined &&
				childList(fn, "params").length === 0 &&
				ns !== undefined &&
				grizzle.includes(ns) &&
				memberName(callee) === "query" &&
				childList(body, "arguments").length === 1
			) {
				starts.set(name, {
					statement: stmt,
					body: t.text.slice(body.start, body.end),
					exported: stmt.type === "ExportNamedDeclaration"
				})
				continue
			}
			const declaredParams = fn === undefined ? [] : childList(fn, "params")
			const params = declaredParams.flatMap((p) => {
				const n = identName(p)
				return n === undefined ? [] : [n]
			})
			const root = chainRoot(body)
			const rootCallee = root?.type === "CallExpression" ? child(root, "callee") : undefined
			const rootNs =
				rootCallee?.type === "MemberExpression" ? identName(child(rootCallee, "object")) : undefined
			if (
				name !== undefined &&
				fn?.type === "ArrowFunctionExpression" &&
				body !== undefined &&
				root !== body &&
				params.length > 0 &&
				params.length === declaredParams.length &&
				rootNs !== undefined &&
				grizzle.includes(rootNs) &&
				memberName(rootCallee) === "query"
			) {
				factories.set(name, {
					statement: stmt,
					params,
					body,
					exported: stmt.type === "ExportNamedDeclaration"
				})
			}
		}
		if (starts.size === 0 && factories.size === 0) {
			continue
		}
		const ms = editsOf(t.text)
		const parents = parentsOf(tree)
		const kept = new Set<string>()
		/** A factory's body with each parameter read as the call's argument. */
		const applied = (
			fct: { readonly params: ReadonlyArray<string>; readonly body: AstNode },
			args: ReadonlyArray<AstNode>
		): string => {
			const inner = editsOf(t.text)
			const at = new Map(fct.params.map((p, i) => [p, args[i]] as const))
			const sub = (x: AstNode): void => {
				const id = x.type === "Identifier" ? identName(x) : undefined
				const arg = id === undefined ? undefined : at.get(id)
				if (arg !== undefined && isReference(x, parents)) {
					inner.overwrite(x.start, x.end, t.text.slice(arg.start, arg.end))
					return
				}
				childrenOf(x).forEach(sub)
			}
			sub(fct.body)
			return inner.slice(fct.body.start, fct.body.end)
		}
		const walk = (n: AstNode): void => {
			const callee = n.type === "CallExpression" ? identName(child(n, "callee")) : undefined
			const start = callee === undefined ? undefined : starts.get(callee)
			if (start !== undefined && childList(n, "arguments").length === 0) {
				ms.overwrite(n.start, n.end, start.body)
				return
			}
			const factory = callee === undefined ? undefined : factories.get(callee)
			const args = n.type === "CallExpression" ? childList(n, "arguments") : []
			const declarator = parents.get(n)
			if (
				factory !== undefined &&
				args.length === factory.params.length &&
				args.every((a) => a.type === "Identifier" || a.type === "MemberExpression") &&
				declarator?.type === "VariableDeclarator" &&
				child(declarator, "init") === n
			) {
				ms.overwrite(n.start, n.end, applied(factory, args))
				return
			}
			const id = n.type === "Identifier" ? identName(n) : undefined
			if (
				id !== undefined &&
				factories.has(id) &&
				isReference(n, parents) &&
				!(
					parents.get(n)?.type === "CallExpression" &&
					child(parents.get(n) ?? n, "callee") === n &&
					parents.get(parents.get(n) ?? n)?.type === "VariableDeclarator"
				)
			) {
				kept.add(id)
			}
			if (
				id !== undefined &&
				starts.has(id) &&
				isReference(n, parents) &&
				parents.get(n)?.type !== "CallExpression"
			) {
				kept.add(id)
			}
			childrenOf(n).forEach(walk)
		}
		for (const stmt of childList(tree, "body")) {
			if (
				![...starts.values()].some((s) => s.statement === stmt) &&
				![...factories.values()].some((s) => s.statement === stmt)
			) {
				walk(stmt)
			}
		}
		for (const [name, s] of factories) {
			if (!s.exported && !kept.has(name)) {
				const doc: unknown = Reflect.get(s.statement, "docStart")
				ms.remove(typeof doc === "number" ? doc : s.statement.start, s.statement.end)
			}
		}
		for (const [name, s] of starts) {
			if (!s.exported && !kept.has(name)) {
				const doc: unknown = Reflect.get(s.statement, "docStart")
				ms.remove(typeof doc === "number" ? doc : s.statement.start, s.statement.end)
			}
		}
		texts.set(t.file, ms.toString())
	}
	return texts
}

/**
 * Each level's relations a module destructures (`const { Interaction, Document } = Qti.relations`) imported by name
 * from the module that exports each (Next's layer has no `relations`): where exactly one module of the run exports a
 * const of that name, the destructuring becomes an import of it; any other stays, for the rewrite to gap.
 */
export const importRelationsByName = (
	trees: ReadonlyArray<ModuleTree>,
	ported: ReadonlySet<string>
): ReadonlyMap<string, string> => {
	const exporters = new Map<string, Array<string>>()
	for (const t of trees) {
		for (const stmt of t.tree === undefined ? [] : childList(t.tree, "body")) {
			const declaration =
				stmt.type === "ExportNamedDeclaration" ? child(stmt, "declaration") : undefined
			for (const d of declaration?.type === "VariableDeclaration"
				? childList(declaration, "declarations")
				: []) {
				const name = identName(child(d, "id"))
				if (name !== undefined) {
					exporters.set(name, [...(exporters.get(name) ?? []), t.file])
				}
			}
		}
	}
	const texts = new Map<string, string>()
	for (const t of trees) {
		const tree = t.tree
		if (tree === undefined || !ported.has(t.file)) {
			continue
		}
		const ms = editsOf(t.text)
		for (const stmt of childList(tree, "body")) {
			const declarators = stmt.type === "VariableDeclaration" ? childList(stmt, "declarations") : []
			const [d] = declarators
			const id = d === undefined ? undefined : child(d, "id")
			const init = d === undefined ? undefined : bare(child(d, "init"))
			if (
				declarators.length !== 1 ||
				id?.type !== "ObjectPattern" ||
				init?.type !== "MemberExpression" ||
				memberName(init) !== "relations" ||
				identName(child(init, "object")) === undefined
			) {
				continue
			}
			const pairs = childList(id, "properties").map((p) => {
				const key = identName(child(p, "key"))
				const local = identName(child(p, "value"))
				const from = key === undefined ? undefined : exporters.get(key)
				return { key, local, from: from?.length === 1 ? from[0] : undefined }
			})
			if (pairs.some((p) => p.key === undefined || p.local === undefined || p.from === undefined)) {
				continue
			}
			const lines = [...Map.groupBy(pairs, (p) => p.from ?? "")].map(([from, ps]) => {
				const path = relative(dirname(t.file), from)
				const names = ps.map((p) =>
					p.key === p.local ? (p.key ?? "") : `${p.key ?? ""} as ${p.local ?? ""}`
				)
				return `import { ${names.join(", ")} } from ${JSON.stringify(path.startsWith(".") ? path : `./${path}`)}`
			})
			ms.overwrite(stmt.start, stmt.end, lines.join("\n"))
		}
		if (ms.hasChanged()) {
			texts.set(t.file, ms.toString())
		}
	}
	return texts
}
