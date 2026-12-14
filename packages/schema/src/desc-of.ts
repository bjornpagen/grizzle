/**
 * descOf: one installation's schema modules' exports, and the installation's declared key, to its compile input
 * (desc.ts), or every refusal the exports hold and their lowering meets, each at its span. The modules declare
 * exactly one installation: one root layer, a layer no exported layer names as a base; a second root is refused
 * (GZ0104) naming both, and modules that export no declaration describe nothing (`noLayer`). Every exported
 * declaration that holds no refusal is lowered once, through one Lower that resolves what it names (a declaration no
 * module exports is GZ0105) and notes where each node was built; the description's sets are put in canonical order, the spans indexed by the
 * nodes' preorder indexes with their files made paths from the project root, and the exports mapped to their modules.
 */

import * as D from "#schema/desc.ts"
import type { InstallationKey } from "#schema/installation.ts"
import { descShape } from "#schema/shape.ts"
import type { SourceSpan } from "#schema/span.ts"
import {
	appendAll,
	type DeclInfo,
	isDecl,
	type Lower,
	type Lowered,
	type Refusal,
	type SchemaInfo
} from "#schema/value.ts"
import { compareCodePoints, preorder, sortDesc } from "#schema/wire.ts"

/** One export of a schema module: the module's path from the project root, the export's identifier, its value. */
export interface ModuleExport {
	readonly module: string
	readonly export: string
	readonly value: unknown
}

/** A refusal with its file a path from the project root. */
export interface Located {
	readonly code: string
	readonly file: string
	readonly line: number
	readonly column: number
	readonly message: string
}

export type Described =
	| { readonly kind: "described"; readonly input: D.CompileInput }
	| { readonly kind: "refused"; readonly refusals: ReadonlyArray<Located> }
	| { readonly kind: "noLayer" }

/** `file` (as the runtime names it, a path) as a path from `root`, `/`-separated. */
const fromRoot = (root: string, file: string): string => {
	const base = root.endsWith("/") ? root : `${root}/`
	return file.startsWith(base) ? file.slice(base.length) : file
}

const located = (root: string, r: Refusal): Located => ({
	code: r.code,
	file: fromRoot(root, r.span.file),
	line: r.span.line,
	column: r.span.column,
	message: r.message
})

const spanText = (s: SourceSpan): string => `${s.file}:${s.line}:${s.column}`

/** The layers `s` reaches, by name, each once; a second schema layer of one name is refused. */
const reachSchemas = (
	s: SchemaInfo,
	into: Map<string, SchemaInfo>,
	refusals: Array<Refusal>
): void => {
	const seen = into.get(s.name)
	if (seen !== undefined) {
		appendAll(
			refusals,
			seen === s
				? []
				: [
						{
							code: "GZ0104",
							span: s.span,
							message: `schema ${s.name} is declared twice (also at ${spanText(seen.span)})`
						}
					]
		)
		return
	}
	into.set(s.name, s)
	for (const b of s.bases) {
		reachSchemas(b, into, refusals)
	}
}

/**
 * The compile input of the installation `installation` the exports declare, its root the one schema layer that is no
 * exported layer's base, its spans' files paths from `root` (the directory of grizzle.config.ts); or every refusal met.
 * The key is written as given (a key readInstallationKey admitted), never derived from the root layer's name.
 */
export const descOf = (
	installation: InstallationKey,
	root: string,
	exports: ReadonlyArray<ModuleExport>
): Described => {
	const refusals: Array<Refusal> = []
	const exported = new Map<DeclInfo, ModuleExport>()
	const byName = new Map<string, DeclInfo>()
	for (const e of exports) {
		if (!isDecl(e.value) || exported.has(e.value.decl)) {
			continue
		}
		const info = e.value.decl
		exported.set(info, e)
		appendAll(refusals, info.refusals)
		if (info.kind === "constraint" || info.kind === "policy") {
			continue
		}
		const key = `${info.kind} ${info.name}`
		const other = byName.get(key)
		appendAll(
			refusals,
			other === undefined
				? []
				: [
						{
							code: "GZ0104",
							span: info.span,
							message: `${info.kind} ${info.name} is declared twice (also at ${spanText(other.span)})`
						}
					]
		)
		byName.set(key, info)
	}
	const schemas = new Map<string, SchemaInfo>()
	for (const info of exported.keys()) {
		reachSchemas(info.schema, schemas, refusals)
	}
	const bases = new Set([...schemas.values()].flatMap((s) => s.bases.map((b) => b.name)))
	const [top, ...others] = [...schemas.values()]
		.filter((s) => !bases.has(s.name))
		.toSorted((a, b) => compareCodePoints(a.name, b.name))
	if (top === undefined) {
		return refusals.length > 0
			? { kind: "refused", refusals: refusals.map((r) => located(root, r)) }
			: { kind: "noLayer" }
	}
	appendAll(
		refusals,
		others.map((other) => ({
			code: "GZ0104",
			span: other.span,
			message: `installation ${installation.text} has two root layers, ${other.name} and ${top.name} (at ${spanText(top.span)}): one installation is one root layer`
		}))
	)
	const input = inputOf(installation, root, top, exported, refusals)
	return input.kind === "input" && refusals.length === 0
		? { kind: "described", input: input.input }
		: { kind: "refused", refusals: refusals.map((r) => located(root, r)) }
}

/** The layers below `top`, each once, each after its bases, the least name first among those ready; `top` last. */
const layersOf = (top: SchemaInfo, refusals: Array<Refusal>): ReadonlyArray<SchemaInfo> => {
	const all = new Map<string, SchemaInfo>()
	reachSchemas(top, all, refusals)
	const order: Array<SchemaInfo> = []
	const orderedNames = new Set<string>()
	const byName = [...all.values()].toSorted((a, b) => compareCodePoints(a.name, b.name))
	const ready = (s: SchemaInfo): boolean =>
		!orderedNames.has(s.name) && s.bases.every((b) => orderedNames.has(b.name))
	for (let next = byName.find(ready); next !== undefined; next = byName.find(ready)) {
		order.push(next)
		orderedNames.add(next.name)
	}
	appendAll(
		refusals,
		order.length === all.size
			? []
			: [{ code: "GZ0106", span: top.span, message: `schema ${top.name}'s layers form a cycle` }]
	)
	return order
}

/** A schema layer of the lowered declarations of `layer`, each joining its member. */
const schemaOf = (layer: SchemaInfo, lowered: ReadonlyArray<Lowered>): D.Schema => {
	const refinements: Array<D.Refinement> = []
	const enumerations: Array<D.Enumeration> = []
	const sums: Array<D.SumType> = []
	const relations: Array<D.Relation> = []
	const constraints: Array<D.Constraint> = []
	const lockGroups: Array<D.LockGroup> = []
	const functions: Array<D.Fn> = []
	const claims: Array<D.Claims> = []
	const policies: Array<D.Policy> = []
	const queries: Array<D.Query> = []
	const updatePrograms: Array<D.UpdateProgram> = []
	const principals: Array<D.Principal> = []
	const loginRoles: Array<D.LoginRole> = []
	const endpoints: Array<D.Endpoint> = []
	const flows: Array<D.Flow> = []
	const ownerExports: Array<D.OwnerExport> = []
	const imports: Array<D.OwnerImport> = []
	const gates: Array<D.Gate> = []
	for (const x of lowered) {
		switch (x.kind) {
			case "refinement":
				refinements.push(x.node)
				break
			case "enumeration":
				enumerations.push(x.node)
				break
			case "sum":
				sums.push(x.node)
				break
			case "relation":
				relations.push(x.node)
				break
			case "constraint":
				constraints.push(x.node)
				break
			case "lockGroup":
				lockGroups.push(x.node)
				break
			case "function":
				functions.push(x.node)
				break
			case "claims":
				claims.push(x.node)
				break
			case "policy":
				policies.push(x.node)
				break
			case "query":
				queries.push(x.node)
				break
			case "updateProgram":
				updatePrograms.push(x.node)
				break
			case "principal":
				principals.push(x.node)
				break
			case "loginRole":
				loginRoles.push(x.node)
				break
			case "endpoint":
				endpoints.push(x.node)
				break
			case "flow":
				flows.push(x.node)
				break
			case "export":
				ownerExports.push(x.node)
				break
			case "import":
				imports.push(x.node)
				break
			case "gate":
				gates.push(x.node)
		}
	}
	return {
		name: layer.name,
		bases: layer.bases.map((b) => b.name),
		refinements,
		enumerations,
		sums,
		relations,
		constraints,
		lockGroups,
		functions,
		claims,
		policies,
		queries,
		updatePrograms,
		principals,
		loginRoles,
		endpoints,
		flows,
		gates,
		exports: ownerExports,
		imports
	}
}

/** The compile input of `top`'s installation, or `none` when its lowering met a refusal (noted in `refusals`). */
const inputOf = (
	installation: InstallationKey,
	root: string,
	top: SchemaInfo,
	exported: ReadonlyMap<DeclInfo, ModuleExport>,
	refusals: Array<Refusal>
): { readonly kind: "input"; readonly input: D.CompileInput } | { readonly kind: "none" } => {
	const layers = layersOf(top, refusals)
	const inLayers = new Set(layers.map((s) => s.name))
	const spans = new Map<object, SourceSpan>()
	const holders: Array<DeclInfo> = []
	const lower: Lower = {
		ref: (target) => {
			const info = target.decl
			const at = holders.at(-1)?.span ?? info.span
			appendAll(
				refusals,
				!exported.has(info)
					? [
							{
								code: "GZ0105",
								span: at,
								message: `${info.kind} ${info.name} is referenced but not exported by any schema module`
							}
						]
					: inLayers.has(info.schema.name)
						? []
						: [
								{
									code: "GZ0105",
									span: at,
									message: `${info.kind} ${info.name} belongs to schema ${info.schema.name}, no layer of ${top.name}`
								}
							]
			)
			return info.name
		},
		spanned: (node, span) => {
			const own = { ...node }
			spans.set(own, span)
			return own
		}
	}
	const schemaNodes = layers.map((layer) => {
		const lowered: Array<Lowered> = []
		for (const info of exported.keys()) {
			if (info.schema !== layer || info.lowering.kind === "refused") {
				continue
			}
			holders.push(info)
			lowered.push(info.lowering.lower(lower))
			holders.pop()
		}
		const node = schemaOf(layer, lowered)
		spans.set(node, layer.span)
		return node
	})
	const [first, ...rest] = schemaNodes
	if (first === undefined) {
		return { kind: "none" }
	}
	const sorted = sortDesc({ root: top.name, schemas: [first, ...rest] }, (from, to) => {
		const s = spans.get(from)
		if (s !== undefined) {
			spans.set(to, s)
		}
	})
	if (sorted.kind === "refused") {
		appendAll(refusals, [
			{
				code: sorted.refusal.code,
				span: top.span,
				message: `${sorted.refusal.path}: ${sorted.refusal.message}`
			}
		])
		return { kind: "none" }
	}
	return {
		kind: "input",
		input: {
			format: D.descFormat,
			version: D.descVersion,
			installation: installation.text,
			description: sorted.description,
			spans: spanTable(root, sorted.description, spans),
			emit: emitMap(exported, inLayers),
			interfaces: []
		}
	}
}

const spanTable = (
	root: string,
	description: D.SemanticDesc,
	spans: ReadonlyMap<object, SourceSpan>
): D.SpanTable => {
	const at = [...preorder(descShape, description)]
		.flatMap(([node, n]) => {
			const s = spans.get(node)
			return s === undefined
				? []
				: [{ n, file: fromRoot(root, s.file), line: s.line, column: s.column }]
		})
		.toSorted((a, b) => a.n - b.n)
	const files = [...new Set(at.map((p) => p.file))].toSorted(compareCodePoints)
	return {
		files,
		spans: at.map((p) => ({
			node: p.n,
			file: files.indexOf(p.file),
			line: p.line,
			column: p.column
		}))
	}
}

const isDeclKind = (k: DeclInfo["kind"]): k is D.DeclKind => k !== "constraint" && k !== "policy"

const emitMap = (
	exported: ReadonlyMap<DeclInfo, ModuleExport>,
	layers: ReadonlySet<string>
): D.EmitMap => ({
	exports: [...exported].flatMap(([info, e]) => {
		const kind = info.kind
		return layers.has(info.schema.name) && isDeclKind(kind)
			? [{ kind, name: info.name, module: e.module, export: e.export }]
			: []
	})
})
