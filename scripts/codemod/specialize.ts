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
import { regex } from "arkregex"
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
import { type AddedExports, specifierOf } from "#scripts/codemod/redirect.ts"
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
	addedExports: AddedExports,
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
						ms.appendLeft(
							last?.end ?? 0,
							`\nimport { ${spec.name} } from ${JSON.stringify(relativeSpecifier(addedExports, t.file, outFile))}`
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
			args: ReadonlyArray<AstNode>,
			named: string | undefined
		): string => {
			const inner = editsOf(t.text)
			const root = chainRoot(fct.body)
			if (named !== undefined && root !== undefined) {
				inner.appendLeft(root.end, `.named(${JSON.stringify(named)})`)
			}
			const at = new Map(fct.params.map((p, i) => [p, args[i]] as const))
			const sub = (x: AstNode): void => {
				const id = x.type === "Identifier" ? identName(x) : undefined
				const arg = id === undefined ? undefined : at.get(id)
				if (arg !== undefined && id !== undefined && isReference(x, parents)) {
					const p = parents.get(x)
					const shorthand = p?.type === "Property" && Reflect.get(p, "shorthand") === true
					const text = t.text.slice(arg.start, arg.end)
					inner.overwrite(x.start, x.end, shorthand ? `${id}: ${text}` : text)
					return
				}
				childrenOf(x).forEach(sub)
			}
			sub(fct.body)
			return inner.slice(fct.body.start, fct.body.end)
		}
		/** An inlined read's name where no binding names it: its factory's and its literal arguments', once in the module. */
		const readNames = new Set<string>()
		const readName = (callee: string, args: ReadonlyArray<AstNode>): string => {
			const parts = args.flatMap((a) => {
				const v = stringValue(a)
				return v === undefined ? [] : [v.replaceAll(NON_NAME, "_")]
			})
			const base = [callee, ...parts].join("_")
			let name = base
			for (let i = 2; readNames.has(name); i++) {
				name = `${base}_${String(i)}`
			}
			readNames.add(name)
			return name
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
			const plain = args.every(
				(a) =>
					a.type === "Identifier" ||
					a.type === "MemberExpression" ||
					a.type === "Literal" ||
					(a.type === "ArrayExpression" &&
						childList(a, "elements").every((e) => e.type === "Literal" || e.type === "Identifier"))
			)
			if (
				factory !== undefined &&
				callee !== undefined &&
				args.length === factory.params.length &&
				plain
			) {
				const bound = declarator?.type === "VariableDeclarator" && child(declarator, "init") === n
				ms.overwrite(
					n.start,
					n.end,
					applied(factory, args, bound ? undefined : readName(callee, args))
				)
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
	addedExports: AddedExports,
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
				const names = ps.map((p) =>
					p.key === p.local ? (p.key ?? "") : `${p.key ?? ""} as ${p.local ?? ""}`
				)
				return `import { ${names.join(", ")} } from ${JSON.stringify(relativeSpecifier(addedExports, t.file, from))}`
			})
			ms.overwrite(stmt.start, stmt.end, lines.join("\n"))
		}
		const own = new Set<string>()
		for (const stmt of childList(tree, "body")) {
			if (stmt.type === "ImportDeclaration") {
				childList(stmt, "specifiers").forEach((x) => own.add(identName(child(x, "local")) ?? ""))
				continue
			}
			const declaration = stmt.type === "ExportNamedDeclaration" ? child(stmt, "declaration") : stmt
			for (const d of declaration?.type === "VariableDeclaration"
				? childList(declaration, "declarations")
				: []) {
				patternNames(child(d, "id")).forEach((n) => own.add(n))
			}
		}
		const added = new Map<string, string>()
		const walk = (n: AstNode): void => {
			const object = n.type === "MemberExpression" ? child(n, "object") : undefined
			const level =
				object?.type === "MemberExpression" && memberName(object) === "relations"
					? identName(child(object, "object"))
					: undefined
			const key = level === undefined ? undefined : memberName(n)
			const from = key === undefined ? undefined : exporters.get(key)
			const file = from?.length === 1 ? from[0] : undefined
			if (
				key !== undefined &&
				file !== undefined &&
				file !== t.file &&
				(!own.has(key) || added.has(key)) &&
				Reflect.get(n, "computed") === false
			) {
				ms.overwrite(n.start, n.end, key)
				added.set(
					key,
					`import { ${key} } from ${JSON.stringify(relativeSpecifier(addedExports, t.file, file))}`
				)
				return
			}
			if (key !== undefined && file === t.file) {
				ms.overwrite(n.start, n.end, key)
				return
			}
			childrenOf(n).forEach(walk)
		}
		childList(tree, "body").forEach((stmt) => {
			if (stmt.type !== "ImportDeclaration") {
				walk(stmt)
			}
		})
		const lastImport = childList(tree, "body")
			.filter((x) => x.type === "ImportDeclaration")
			.at(-1)
		if (added.size > 0) {
			ms.appendLeft(lastImport?.end ?? 0, `\n${[...added.values()].join("\n")}`)
		}
		if (ms.hasChanged()) {
			texts.set(t.file, ms.toString())
		}
	}
	return texts
}

/** An argument a level function is called with, as its body reads it: a name, or a record of names. */
type ArgText =
	| { readonly kind: "name"; readonly text: string }
	| { readonly kind: "record"; readonly text: string; readonly fields: ReadonlyMap<string, string> }

/**
 * The level functions a consumer calls on levels it declares itself (metis's `registryOf(Rubrics, roster)`,
 * `deliveryOf(ledgerOf(Registry))`), specialized into the consumer module itself (the lead's ruling (a), 14 Dec): a
 * separate module would import the consumer's level while the consumer imports it back, an ESM cycle. Each local the
 * body declares becomes a top-level declaration before the statement that calls it, under its own name where the module
 * has none of it (so every relation, `CompileVerdict` among them, is a named export); a record the function returns
 * becomes a record of those declarations; a parameter read whole is its argument, a record argument's member its
 * field. A body's \`<param>.relations\` destructuring reads each relation by name: a declaration this specialization
 * made, or the module of the run that exports it. A call whose argument is such a call is specialized on its result.
 */
export const specializeInModule = (
	addedExports: AddedExports,
	trees: ReadonlyArray<ModuleTree>,
	rewritten: ReadonlySet<string>,
	isLibrary: (file: string) => boolean
): ReadonlyMap<string, string> => {
	const libraries = new Map<string, Library>()
	const exporters = new Map<string, Array<string>>()
	const exportsNeeded = new Map<string, Set<string>>()
	for (const t of trees) {
		const lib = isLibrary(t.file) ? libraryOf(t) : undefined
		if (lib !== undefined) {
			libraries.set(t.file, lib)
		}
		for (const stmt of t.tree === undefined ? [] : childList(t.tree, "body")) {
			const declaration =
				stmt.type === "ExportNamedDeclaration" ? child(stmt, "declaration") : undefined
			for (const d of declaration?.type === "VariableDeclaration"
				? childList(declaration, "declarations")
				: []) {
				const n = identName(child(d, "id"))
				if (n !== undefined) {
					exporters.set(n, [...(exporters.get(n) ?? []), t.file])
				}
			}
		}
	}
	const fnOf = (
		lib: Library,
		name: string
	):
		| {
				readonly lib: Library
				readonly name: string
				readonly params: ReadonlyArray<string>
				readonly fn: AstNode
		  }
		| undefined => {
		const local = bare(lib.bindings.get(name)?.init)
		const params = local?.type === "ArrowFunctionExpression" ? childList(local, "params") : []
		const names = params.flatMap((p) => {
			const n = identName(p)
			return n === undefined ? [] : [n]
		})
		if (
			local?.type === "ArrowFunctionExpression" &&
			params.length > 0 &&
			names.length === params.length
		) {
			return { lib, name, params: names, fn: local }
		}
		const i = lib.imports.get(name)
		const from =
			i === undefined || i.namespace || i.resolved === undefined
				? undefined
				: libraries.get(i.resolved)
		return from === undefined || i === undefined ? undefined : fnOf(from, i.imported)
	}
	const texts = new Map<string, string>()
	for (const t of trees) {
		const tree = t.tree
		const consumer =
			tree === undefined || !rewritten.has(t.file) || isLibrary(t.file) ? undefined : libraryOf(t)
		if (tree === undefined || consumer === undefined) {
			continue
		}
		const taken = new Set<string>([...consumer.bindings.keys(), ...consumer.imports.keys()])
		for (const stmt of childList(tree, "body")) {
			const declaration = stmt.type === "ExportNamedDeclaration" ? child(stmt, "declaration") : stmt
			for (const d of declaration?.type === "VariableDeclaration"
				? childList(declaration, "declarations")
				: []) {
				patternNames(child(d, "id")).forEach((n) => taken.add(n))
			}
		}
		const fresh = (base: string, prefix: string): string => {
			const first = taken.has(base) ? `${prefix}${upper(base)}` : base
			let name = first
			for (let i = 2; taken.has(name); i++) {
				name = `${first}${String(i)}`
			}
			taken.add(name)
			return name
		}
		const imports = new Set<string>()
		/** Each relation or local a specialization declared, by its own name: what a `.relations` destructuring reads. */
		const named = new Map<string, string>()
		const specs = new Map<
			string,
			{ readonly name: string; readonly fields: ReadonlyMap<string, string> | undefined } | "failed"
		>()
		let pending: Array<string> = []
		/** Each specialized layer's relations and laws, by its declaration: what a `...X.relations` spread lists. */
		const layers = new Map<
			string,
			{ readonly relations: ReadonlyArray<string>; readonly laws: ReadonlyArray<string> }
		>()

		/** Each name a specialization imports, by its module and name there: the name it stands under here. */
		const importedAs = new Map<string, string>()
		/** A module's export imported here, under its own name where this module has none of it. */
		const importAt = (file: string, name: string): string => {
			const key = `${file}\u0000${name}`
			const had = importedAs.get(key)
			if (had !== undefined) {
				return had
			}
			const already = [...consumer.imports].find(
				([, c]) => c.resolved === file && !c.namespace && c.imported === name
			)
			const local =
				already?.[0] ??
				fresh(
					name,
					lower(
						file.split("/").at(-1)?.replace(SOURCE_EXT, "").replaceAll(NON_NAME, "") ?? "imported"
					)
				)
			importedAs.set(key, local)
			if (already === undefined) {
				imports.add(
					`import { ${name === local ? local : `${name} as ${local}`} } from ${JSON.stringify(relativeSpecifier(addedExports, t.file, file))}`
				)
			}
			return local
		}
		const importFrom = (lib: Library, id: string): string | undefined => {
			const i = lib.imports.get(id)
			const own = i === undefined && lib.bindings.has(id)
			if (i === undefined && !own) {
				return undefined
			}
			const resolved = own ? lib.file : i?.resolved
			const imported = own ? id : (i?.imported ?? id)
			const namespace = !own && i?.namespace === true
			const key = `${resolved ?? i?.specifier ?? ""}\u0000${namespace ? "*" : imported}`
			const had = importedAs.get(key)
			if (had !== undefined) {
				return had
			}
			const already = [...consumer.imports].find(
				([, c]) =>
					c.resolved === resolved &&
					c.namespace === namespace &&
					(namespace || c.imported === imported)
			)
			if (already !== undefined) {
				importedAs.set(key, already[0])
				return already[0]
			}
			if (own) {
				exportsNeeded.set(lib.file, (exportsNeeded.get(lib.file) ?? new Set()).add(id))
			}
			const spec =
				own || i === undefined
					? relativeSpecifier(addedExports, t.file, lib.file)
					: i.specifier.startsWith(".") || i.specifier.startsWith("#")
						? i.resolved === undefined
							? i.specifier
							: relativeSpecifier(addedExports, t.file, i.resolved)
						: i.specifier
			const from =
				(resolved ?? spec).split("/").at(-1)?.replace(SOURCE_EXT, "").replaceAll(NON_NAME, "") ??
				"imported"
			const local = fresh(id, lower(from))
			importedAs.set(key, local)
			imports.add(
				namespace
					? `import * as ${local} from ${JSON.stringify(spec)}`
					: `import { ${imported === local ? local : `${imported} as ${local}`} } from ${JSON.stringify(spec)}`
			)
			return local
		}

		const specialize = (
			target: {
				readonly lib: Library
				readonly name: string
				readonly params: ReadonlyArray<string>
				readonly fn: AstNode
			},
			args: ReadonlyArray<ArgText>
		):
			| { readonly name: string; readonly fields: ReadonlyMap<string, string> | undefined }
			| "failed" => {
			const { lib, name, params, fn } = target
			const key = `${lib.file}\u0000${name}\u0000${args.map((a) => a.text).join("\u0001")}`
			const had = specs.get(key)
			if (had !== undefined) {
				return had
			}
			specs.set(key, "failed")
			const prefix = `${lower(args[0]?.text ?? "level")}${upper(name)}`
			const body = child(fn, "body")
			const statements = body?.type === "BlockStatement" ? childList(body, "body") : []
			const last = statements.at(-1)
			const returned =
				body?.type === "BlockStatement"
					? last?.type === "ReturnStatement"
						? child(last, "argument")
						: undefined
					: body
			if (body === undefined || returned === undefined || args.length !== params.length) {
				return "failed"
			}
			const byParam = new Map(params.map((p, i) => [p, args[i]] as const))
			const locals = new Map<string, string>()
			const records = new Map<string, ReadonlyMap<string, string>>()
			const mine: Array<string> = []
			const textOf = (n: AstNode): string | undefined => {
				const ms = editsOf(lib.text)
				const shadowed = declaredIn(n)
				const walk = (x: AstNode): boolean => {
					const object = x.type === "MemberExpression" ? child(x, "object") : undefined
					const objectName = identName(object)
					const field = memberName(x)
					const record =
						objectName === undefined || shadowed.has(objectName)
							? undefined
							: records.get(objectName)
					const arg =
						objectName === undefined || shadowed.has(objectName)
							? undefined
							: byParam.get(objectName)
					if (field !== undefined && Reflect.get(x, "computed") === false) {
						const target0 =
							record?.get(field) ?? (arg?.kind === "record" ? arg.fields.get(field) : undefined)
						if (target0 !== undefined) {
							ms.overwrite(x.start, x.end, target0)
							return true
						}
						if (record !== undefined) {
							return false
						}
					}
					const spread = x.type === "SpreadElement" ? child(x, "argument") : undefined
					const spreadOf =
						spread?.type === "MemberExpression" ? identName(child(spread, "object")) : undefined
					const spreadField = spread?.type === "MemberExpression" ? memberName(spread) : undefined
					const spreadLayer =
						spreadOf === undefined || shadowed.has(spreadOf)
							? undefined
							: layers.get(locals.get(spreadOf) ?? byParam.get(spreadOf)?.text ?? "")
					if (
						spreadLayer !== undefined &&
						(spreadField === "relations" || spreadField === "laws")
					) {
						const items = spreadField === "relations" ? spreadLayer.relations : spreadLayer.laws
						ms.overwrite(x.start, x.end, items.length === 0 ? "...[]" : items.join(", "))
						return true
					}
					const call = x.type === "CallExpression" ? nestedCall(x, shadowed) : undefined
					if (call !== undefined) {
						const inner = specialize(call.target, call.args)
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
						const replaced = byParam.get(id)?.text ?? locals.get(id) ?? importFrom(lib, id)
						if (replaced !== undefined && replaced !== id) {
							ms.overwrite(x.start, x.end, shorthand ? `${id}: ${replaced}` : replaced)
						}
						return true
					}
					return childrenOf(x).every(walk)
				}
				return walk(n) ? ms.slice(n.start, n.end) : undefined
			}
			/** A call in the body of another level function on this one's parameters. */
			const nestedCall = (
				x: AstNode,
				shadowed: ReadonlySet<string>
			):
				| {
						readonly target: NonNullable<ReturnType<typeof fnOf>>
						readonly args: ReadonlyArray<ArgText>
				  }
				| undefined => {
				const callee = identName(child(x, "callee"))
				const callArgs = childList(x, "arguments")
				const target0 = callee === undefined || shadowed.has(callee) ? undefined : fnOf(lib, callee)
				const mapped = callArgs.map((a): ArgText | undefined => {
					const id = identName(a) ?? ""
					const local = shadowed.has(id) ? undefined : locals.get(id)
					return (
						byParam.get(id) ?? (local === undefined ? undefined : { kind: "name", text: local })
					)
				})
				return target0 === undefined || mapped.length === 0 || mapped.some((m) => m === undefined)
					? undefined
					: { target: target0, args: mapped.flatMap((m) => (m === undefined ? [] : [m])) }
			}
			for (const stmt of statements.slice(0, -1)) {
				if (stmt.type === "TypeAliasDeclaration") {
					mine.push(lib.text.slice(stmt.start, stmt.end))
					continue
				}
				const declarators =
					stmt.type === "VariableDeclaration" ? childList(stmt, "declarations") : undefined
				if (declarators === undefined) {
					return "failed"
				}
				for (const d of declarators) {
					const id = child(d, "id")
					const init = child(d, "init")
					const local = identName(id)
					const relationsOf =
						init?.type === "MemberExpression" && memberName(init) === "relations"
							? identName(child(init, "object"))
							: undefined
					if (
						relationsOf !== undefined &&
						(byParam.has(relationsOf) || locals.has(relationsOf)) &&
						id?.type === "ObjectPattern"
					) {
						for (const p of childList(id, "properties")) {
							const k = identName(child(p, "key"))
							const v = identName(child(p, "value"))
							const own = k === undefined ? undefined : named.get(k)
							const all = k === undefined ? [] : (exporters.get(k) ?? [])
							const near = all.filter((e) => e.startsWith(libraryScope(lib.file)))
							const from = all.length === 1 ? all : near
							if (k === undefined || v === undefined) {
								return "failed"
							}
							if (own !== undefined) {
								locals.set(v, own)
								continue
							}
							if (from.length !== 1 || from[0] === undefined) {
								return "failed"
							}
							locals.set(v, importAt(from[0], k))
						}
						continue
					}
					const call = init?.type === "CallExpression" ? nestedCall(init, new Set()) : undefined
					const inner = call === undefined ? undefined : specialize(call.target, call.args)
					if (inner === "failed") {
						return "failed"
					}
					if (local !== undefined && inner !== undefined) {
						locals.set(local, inner.name)
						if (inner.fields !== undefined) {
							records.set(local, inner.fields)
						}
						continue
					}
					if (inner?.fields !== undefined && id?.type === "ObjectPattern") {
						for (const p of childList(id, "properties")) {
							const k = identName(child(p, "key"))
							const v = identName(child(p, "value"))
							const target0 = k === undefined ? undefined : inner.fields.get(k)
							if (v === undefined || target0 === undefined) {
								return "failed"
							}
							locals.set(v, target0)
						}
						continue
					}
					const text = init === undefined ? undefined : textOf(init)
					if (text === undefined || id === undefined) {
						return "failed"
					}
					if (local !== undefined) {
						const declared = fresh(local, prefix)
						locals.set(local, declared)
						named.set(local, declared)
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
						const declared = fresh(v, prefix)
						locals.set(v, declared)
						named.set(v, declared)
						return `${k}: ${declared}`
					})
					mine.push(`export const { ${keyed.join(", ")} } = ${text}`)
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
					const declared = fresh(k, prefix)
					mine.push(`export const ${declared} = ${text}`)
					fields.set(k, declared)
				}
				const specName = fresh(prefix, prefix)
				mine.push(
					`export const ${specName} = { ${[...fields].map(([k, v]) => (k === v ? k : `${k}: ${v}`)).join(", ")} }`
				)
				const spec = { name: specName, fields }
				specs.set(key, spec)
				pending = [...pending, ...mine]
				return spec
			}
			const text = textOf(returned)
			if (text === undefined) {
				return "failed"
			}
			const specName = fresh(prefix, prefix)
			mine.push(`export const ${specName} = ${text}`)
			const layerArgs = result?.type === "CallExpression" ? childList(result, "arguments") : []
			const [relationsArg, lawsArg] = layerArgs.slice(-2)
			const listed = (a: AstNode | undefined): ReadonlyArray<string> | undefined =>
				a?.type === "ArrayExpression"
					? childList(a, "elements").flatMap((e) => {
							const t0 = textOf(e)
							return t0 === undefined ? [] : [t0]
						})
					: undefined
			const relationsList = listed(relationsArg)
			const lawsList = listed(lawsArg)
			if (relationsList !== undefined && lawsList !== undefined) {
				layers.set(specName, { relations: relationsList, laws: lawsList })
			}
			const spec = { name: specName, fields: undefined }
			specs.set(key, spec)
			pending = [...pending, ...mine]
			return spec
		}

		const ms = editsOf(t.text)
		/** A consumer call's argument as a specialization reads it, or undefined where it is none it takes. */
		const argOf = (a: AstNode): ArgText | undefined => {
			const name = identName(a)
			if (
				name !== undefined &&
				(consumer.bindings.has(name) || consumer.imports.has(name) || taken.has(name))
			) {
				return { kind: "name", text: name }
			}
			if (a.type === "ObjectExpression") {
				const fields = new Map<string, string>()
				for (const p of childList(a, "properties")) {
					const k = identName(child(p, "key"))
					const v = identName(child(p, "value"))
					if (k === undefined || v === undefined) {
						return undefined
					}
					fields.set(k, v)
				}
				return { kind: "record", text: t.text.slice(a.start, a.end), fields }
			}
			return undefined
		}
		/** Specializes the calls in a consumer node, innermost first: the spec name a call becomes, where it does. */
		const visit = (n: AstNode): string | undefined => {
			if (n.type !== "CallExpression") {
				childrenOf(n).forEach(visit)
				return undefined
			}
			const callArgs = childList(n, "arguments")
			const innerNames = callArgs.map((a) => (a.type === "CallExpression" ? visit(a) : undefined))
			const callee = identName(child(n, "callee"))
			const fnImport = callee === undefined ? undefined : consumer.imports.get(callee)
			const lib = fnImport?.resolved === undefined ? undefined : libraries.get(fnImport.resolved)
			const target =
				lib === undefined || fnImport === undefined ? undefined : fnOf(lib, fnImport.imported)
			const args = callArgs.map((a, i) => {
				const inner = innerNames[i]
				return inner === undefined ? argOf(a) : ({ kind: "name", text: inner } as const)
			})
			const local = args.some(
				(a) => a?.kind === "record" || (a?.kind === "name" && !consumer.imports.has(a.text))
			)
			if (target === undefined || !local || args.some((a) => a === undefined)) {
				callArgs.forEach((a, i) => {
					if (innerNames[i] === undefined) {
						visit(a)
					}
				})
				return undefined
			}
			const spec = specialize(
				target,
				args.flatMap((a) => (a === undefined ? [] : [a]))
			)
			if (spec === "failed") {
				return undefined
			}
			ms.overwrite(n.start, n.end, spec.name)
			return spec.name
		}
		for (const stmt of childList(tree, "body")) {
			if (stmt.type === "ImportDeclaration") {
				continue
			}
			pending = []
			visit(stmt)
			if (pending.length > 0) {
				const doc: unknown = Reflect.get(stmt, "docStart")
				ms.appendLeft(typeof doc === "number" ? doc : stmt.start, `${pending.join("\n\n")}\n\n`)
			}
		}
		if (!ms.hasChanged()) {
			continue
		}
		const lastImport = childList(tree, "body")
			.filter((s) => s.type === "ImportDeclaration")
			.at(-1)
		const own = new Set(
			childList(tree, "body")
				.filter((s) => s.type === "ImportDeclaration")
				.map((s) => t.text.slice(s.start, s.end))
		)
		const added = [...imports].filter((i) => !own.has(i))
		if (added.length > 0) {
			ms.appendLeft(lastImport?.end ?? 0, `\n${added.join("\n")}`)
		}
		texts.set(t.file, ms.toString())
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
		if (ms.hasChanged()) {
			texts.set(file, ms.toString())
		}
	}
	return texts
}

/** The packages directory a library stands in (qti-pie's), where a relation it reads by name is declared. */
const libraryScope = (file: string): string => {
	const at = file.indexOf("/packages/")
	return at < 0 ? file : file.slice(0, at + "/packages/".length)
}

/** A module path's TypeScript extension. */
const SOURCE_EXT = regex("\\.tsx?$", "u")

/** What a read's name may not hold. */
const NON_NAME = regex("[^A-Za-z0-9_]", "gu")

/** The specifier one module reads another by (redirect.ts specifierOf), a relative path only where neither form exists. */
const relativeSpecifier = (addedExports: AddedExports, from: string, to: string): string => {
	const path = relative(dirname(from), to)
	return specifierOf(addedExports, from, to) ?? (path.startsWith(".") ? path : `./${path}`)
}
