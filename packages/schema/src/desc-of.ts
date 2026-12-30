/**
 * descOf: a schema module's exports to the compile inputs of the installations they declare (desc.ts), or every
 * refusal the exports hold and their lowering meets, each at its span. The exports are layers (g.schema, g.layer) and
 * what names a layer it reads (queries, update programs, access declarations, flows), each exported by name or inside
 * an exported array. One installation per layer reached that is no reached layer's base. Its members are what its
 * layers list (a member two layers list is GZ0104; one a declaration reaches that no layer of the installation lists is
 * GZ0105); a named type is listing in the lowest layer whose declarations reach it. Every declaration that holds no
 * refusal is lowered once, through one Lower that resolves what it names and notes where each node was built; the
 * description's sets are put in canonical order, the spans indexed by the nodes' preorder indexes with their files made
 * paths from the project root, and each declaration mapped to the module that exports it or its layer, under its name.
 */

import * as D from "#schema/desc.ts"
import { type Grant, type GrantTarget, isExternalPrincipal, isGrant } from "#schema/publish.ts"
import { descShape } from "#schema/shape.ts"
import type { SourceSpan } from "#schema/span.ts"
import {
	appendAll,
	type DeclInfo,
	type Foreign,
	isDecl,
	type Lower,
	type Lowered,
	type Refusal,
	type SchemaInfo
} from "#schema/value.ts"
import { canonical, compareCodePoints, preorder, sortDesc } from "#schema/wire.ts"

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
	| { readonly kind: "described"; readonly inputs: ReadonlyArray<D.CompileInput> }
	| { readonly kind: "refused"; readonly refusals: ReadonlyArray<Located> }

/**
 * `file` (as the runtime names it, an absolute path) as a path from `root`, `/`-separated: the project path the
 * description holds (Desc.Ast's isProjectPath), `..` segments first for a module outside `root`'s directory (another
 * package of the workspace), so every module has exactly one path, as the CLI names its modules (path.relative).
 */
const fromRoot = (root: string, file: string): string => {
	const segments = (p: string): ReadonlyArray<string> => p.split("/").filter((s) => s.length > 0)
	const r = segments(root)
	const f = segments(file)
	const shared = r.findIndex((s, i) => f[i] !== s)
	const common = Math.min(shared === -1 ? r.length : shared, f.length - 1)
	return [...r.slice(common).map(() => ".."), ...f.slice(common)].join("/")
}

/** Unique located refusals in first-seen order: a shared FieldType refusal (e.g. g.regexOf) is reported once. */
const uniqueLocated = (root: string, rs: ReadonlyArray<Refusal>): ReadonlyArray<Located> => {
	const seen = new Set<string>()
	const out: Array<Located> = []
	for (const r of rs) {
		const l = located(root, r)
		const key = `${l.file}:${l.line}:${l.column}:${l.code}:${l.message}`
		if (!seen.has(key)) {
			seen.add(key)
			out.push(l)
		}
	}
	return out
}

const located = (root: string, r: Refusal): Located => ({
	code: r.code,
	file: fromRoot(root, r.span.file),
	line: r.span.line,
	column: r.span.column,
	message: r.message
})

const spanText = (s: SourceSpan): string => `${s.file}:${s.line}:${s.column}`

/** The kinds the generated module names none of: each is described, never emitted. */
const unnamed: ReadonlySet<DeclInfo["kind"]> = new Set<DeclInfo["kind"]>([
	"constraint",
	"watch",
	"psqlLogin",
	"publication"
])

const isDeclKind = (k: DeclInfo["kind"]): k is D.DeclKind => !unnamed.has(k)

/** The layers `s` reaches, by name, each once; a second layer of one name is refused. */
const reachLayers = (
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
		reachLayers(b, into, refusals)
	}
}

/** The names of the layers at or below `s`. */
const closureOf = (s: SchemaInfo, into: Set<string>): ReadonlySet<string> => {
	if (!into.has(s.name)) {
		into.add(s.name)
		for (const b of s.bases) {
			closureOf(b, into)
		}
	}
	return into
}

/** An exported declaration's declaration and the module that exports it. */
interface Exported {
	readonly info: DeclInfo
	readonly module: string
}

/** Generated JavaScript has one value namespace per module. A login and a program can share
 * a database name in different modules, but cannot both bind that name in one file. */
const valueCollisions = (readers: ReadonlyArray<Exported>): ReadonlyArray<Refusal> => {
	const modules = new Map<string, Map<string, DeclInfo>>()
	const errors: Array<Refusal> = []
	for (const { info, module } of readers) {
		if (
			info.kind !== "query" &&
			info.kind !== "snapshot" &&
			info.kind !== "updateProgram" &&
			info.kind !== "loginRole"
		) {
			continue
		}
		const names = modules.get(module) ?? new Map<string, DeclInfo>()
		modules.set(module, names)
		const first = names.get(info.name)
		if (first === undefined) {
			names.set(info.name, info)
		} else if (first.kind !== info.kind) {
			errors.push({
				code: "GZ0104",
				span: info.span,
				message: `${info.kind} ${info.name} and ${first.kind} ${first.name} (at ${spanText(first.span)}) bind the same generated value in ${module}. Give them distinct names or export them from separate schema modules.`
			})
		}
	}
	return errors
}

/**
 * The compile input of every installation the exports declare, its spans' files paths from `root` (the directory of
 * grizzle.config.ts); or every refusal met.
 */
export const descOf = (root: string, exports: ReadonlyArray<ModuleExport>): Described => {
	const refusals: Array<Refusal> = []
	/** Every exported declaration, by name or in an exported array, each once, at the first module exporting it. */
	const exported = new Map<DeclInfo, Exported>()
	const grants = new Set<Grant>()
	for (const e of exports) {
		const values: ReadonlyArray<unknown> = Array.isArray(e.value) ? e.value : [e.value]
		for (const v of values) {
			if (isDecl(v) && !exported.has(v.decl)) {
				exported.set(v.decl, { info: v.decl, module: e.module })
			} else if (isGrant(v) && !grants.has(v)) {
				grants.add(v)
				if (v.given.kind === "refused") {
					appendAll(refusals, v.given.refusals)
				}
			}
		}
	}
	/** The layers: every exported one and every one a reader names, with their bases. */
	const layers = new Map<string, SchemaInfo>()
	const layerModules = new Map<SchemaInfo, string>()
	const readers: Array<Exported> = []
	for (const x of exported.values()) {
		const p = x.info.locus
		if (p.kind === "layer") {
			layerModules.set(p.info, x.module)
			appendAll(refusals, x.info.refusals)
			reachLayers(p.info, layers, refusals)
		} else if (p.kind === "reads") {
			readers.push(x)
			appendAll(refusals, x.info.refusals)
			reachLayers(p.layer, layers, refusals)
		}
	}
	for (const s of layers.values()) {
		appendAll(
			refusals,
			layerModules.has(s)
				? []
				: [
						{
							code: "GZ0105",
							span: s.span,
							message: `schema ${s.name} is reached but no schema module exports it`
						}
					]
		)
	}
	/** Each member at the one layer that lists it. */
	const listing = new Map<DeclInfo, SchemaInfo>()
	for (const s of layers.values()) {
		for (const m of s.members) {
			const other = listing.get(m.decl)
			appendAll(
				refusals,
				other === undefined
					? m.decl.refusals
					: [
							{
								code: "GZ0104",
								span: m.decl.span,
								message: `${m.decl.kind} ${m.decl.name} is listed by schema ${s.name} and by schema ${other.name}`
							}
						]
			)
			if (other === undefined) {
				listing.set(m.decl, s)
			}
		}
	}
	for (const x of exported.values()) {
		appendAll(
			refusals,
			x.info.locus.kind === "member" && !listing.has(x.info)
				? [
						{
							code: "GZ0105",
							span: x.info.span,
							message: `${x.info.kind} ${x.info.name} is exported but listed by no schema: list it in its layer`
						}
					]
				: []
		)
	}
	appendAll(refusals, valueCollisions(readers))
	const bases = new Set([...layers.values()].flatMap((s) => s.bases.map((b) => b.name)))
	const roots = new Map([...layers].filter(([name]) => !bases.has(name)))
	const inputs = [...roots.values()]
		.toSorted((a, b) => compareCodePoints(a.name, b.name))
		.flatMap((top) =>
			inputOf(root, top, { listing, readers, layerModules, roots, grants: [...grants] }, refusals)
		)
	return refusals.length > 0
		? { kind: "refused", refusals: uniqueLocated(root, refusals) }
		: { kind: "described", inputs }
}

/**
 * Two declarations of one kind and name in two layers, refused (constraints, policies, watches and psql logins aside);
 * two of one layer are one declaration where their descriptions are one (sameDeclarations, as the layer is lowered).
 */
const duplicateNames = (
	infos: ReadonlyArray<DeclInfo>,
	layerOf: (info: DeclInfo) => SchemaInfo | undefined
): ReadonlyArray<Refusal> => {
	const byName = new Map<string, DeclInfo>()
	return infos.flatMap((info): ReadonlyArray<Refusal> => {
		if (unnamed.has(info.kind)) {
			return []
		}
		const key = `${info.kind} ${info.name}`
		const other = byName.get(key)
		byName.set(key, other ?? info)
		return other === undefined || layerOf(other) === layerOf(info)
			? []
			: [
					{
						code: "GZ0104",
						span: info.span,
						message: `${info.kind} ${info.name} is declared twice (also at ${spanText(other.span)})`
					}
				]
	})
}

/** The schema's array each lowered kind lists its nodes in. */
const listedIn: { readonly [K in Lowered["kind"]]: keyof D.Schema } = {
	refinement: "refinements",
	enumeration: "enumerations",
	sum: "sums",
	relation: "relations",
	constraint: "constraints",
	lockGroup: "lockGroups",
	function: "functions",
	claims: "claims",
	query: "queries",
	snapshot: "snapshots",
	updateProgram: "updatePrograms",
	principal: "principals",
	loginRole: "loginRoles",
	endpoint: "endpoints",
	flow: "flows",
	watch: "watches",
	psqlLogin: "psqlLogins",
	publication: "publications"
}

/** A lowered node's canonical text, at its shape in the description (its schema array's element). */
const canonicalOf = (x: Lowered): string => {
	const descRecord = descShape.t === "branch" ? descShape.whenAbsent : descShape
	const schemas = descRecord.t === "record" ? descRecord.members["schemas"] : undefined
	const schema = schemas?.t === "array" ? schemas.of : undefined
	const listed = schema?.t === "record" ? schema.members[listedIn[x.kind]] : undefined
	const shape = listed?.t === "array" ? listed.of : undefined
	const written = shape === undefined ? undefined : canonical(shape, x.node, "$")
	return written?.kind === "text" ? written.text : `${x.kind} ${JSON.stringify(x.node)}`
}

/**
 * A layer's lowered declarations, each named one once: a declaration's identity is its content, so a second
 * declaration of a name (a factory called again with what it was called with) is the first where its canonical
 * description is the first's, and refused GZ0104 where it differs, naming both. `kept` gains each declaration kept,
 * the one whose node the description holds and the one the emit map names, so the two never disagree.
 */
const sameDeclarations = (
	declared: ReadonlyArray<readonly [DeclInfo, Lowered]>,
	refusals: Array<Refusal>,
	kept: Set<DeclInfo>
): Array<Lowered> => {
	const byName = new Map<string, readonly [DeclInfo, string]>()
	return declared.flatMap(([info, x]) => {
		if (unnamed.has(info.kind)) {
			kept.add(info)
			return [x]
		}
		const key = `${info.kind} ${info.name}`
		const first = byName.get(key)
		if (first === undefined) {
			byName.set(key, [info, canonicalOf(x)])
			kept.add(info)
			return [x]
		}
		const [firstInfo, firstText] = first
		if (firstInfo !== info && firstText !== canonicalOf(x)) {
			refusals.push({
				code: "GZ0104",
				span: info.span,
				message: `${info.kind} ${info.name} is declared twice, differently (also at ${spanText(firstInfo.span)})`
			})
		}
		return []
	})
}

/** The layers below `top`, each once, each after its bases, the least name first among those ready; `top` last. */
const layersOf = (top: SchemaInfo, refusals: Array<Refusal>): ReadonlyArray<SchemaInfo> => {
	const all = new Map<string, SchemaInfo>()
	reachLayers(top, all, refusals)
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

/** What the walk found: each member's layer, the readers, and each layer's module. */
interface Found {
	readonly listing: ReadonlyMap<DeclInfo, SchemaInfo>
	readonly readers: ReadonlyArray<Exported>
	readonly layerModules: ReadonlyMap<SchemaInfo, string>
	/** The installations' roots, by name: the layers no layer reached extends. */
	readonly roots: ReadonlyMap<string, SchemaInfo>
	/** Every grant the schema modules export. */
	readonly grants: ReadonlyArray<Grant>
}

/** What a declaration is lowered in: a layer, or (for a named type) the type, whose layer is decided after. */
type Holder =
	| { readonly kind: "layer"; readonly info: DeclInfo; readonly layer: SchemaInfo }
	| { readonly kind: "type"; readonly info: DeclInfo }

const inputOf = (
	root: string,
	top: SchemaInfo,
	found: Found,
	refusals: Array<Refusal>
): ReadonlyArray<D.CompileInput> => {
	const layers = layersOf(top, refusals)
	const inLayers = new Set(layers.map((s) => s.name))
	const closures = new Map(layers.map((s) => [s.name, closureOf(s, new Set())]))
	const reaches = (from: SchemaInfo, to: string): boolean =>
		closures.get(from.name)?.has(to) ?? false
	const readers = new Set(
		found.readers.flatMap((r) =>
			r.info.locus.kind === "reads" && inLayers.has(r.info.locus.layer.name) ? [r.info] : []
		)
	)
	const installationListed = [...found.listing.entries()]
		.filter(([, s]) => inLayers.has(s.name))
		.map(([info]) => info)
	appendAll(
		refusals,
		duplicateNames([...installationListed, ...readers], (info) =>
			info.locus.kind === "reads" ? info.locus.layer : found.listing.get(info)
		)
	)
	const spans = new Map<object, SourceSpan>()
	const holders: Array<Holder> = []
	/** Each named type reached: the layers whose declarations reach it, and the types that reach it. */
	const typeReach = new Map<DeclInfo, Set<string>>()
	const typeUsers = new Map<DeclInfo, Set<DeclInfo>>()
	const reachType = (info: DeclInfo, holder: Holder): void => {
		const known = typeReach.get(info)
		if (known === undefined) {
			appendAll(refusals, info.refusals)
		}
		const layersOfType = known ?? new Set<string>()
		typeReach.set(info, layersOfType)
		if (holder.kind === "layer") {
			layersOfType.add(holder.layer.name)
		} else {
			const users = typeUsers.get(info) ?? new Set<DeclInfo>()
			users.add(holder.info)
			typeUsers.set(info, users)
		}
	}
	const refuse = (code: string, span: SourceSpan, message: string): void => {
		refusals.push({ code, span, message })
	}
	/** The installation holding `info` (the one root reaching its layer) and that layer, or refused (GZ0105). */
	const foreignOf = (info: DeclInfo): Foreign => {
		const at = (holders.at(-1) ?? { kind: "type", info }).info.span
		const p = info.locus
		const listed = found.listing.get(info)
		const [layer] =
			p.kind === "member"
				? listed === undefined
					? []
					: [listed]
				: p.kind === "reads" && found.readers.some((r) => r.info === info)
					? [p.layer]
					: []
		if (layer === undefined) {
			refuse(
				"GZ0105",
				at,
				`${info.kind} ${info.name} of another installation is listed by no schema and exported by no module`
			)
			return { root: "", layer: "" }
		}
		const owners = [...found.roots.values()].filter((r) => closureOf(r, new Set()).has(layer.name))
		const [owner, ...more] = owners
		if (owner === undefined) {
			refuse(
				"GZ0105",
				at,
				`${info.kind} ${info.name} belongs to schema ${layer.name}, which no installation's root reaches`
			)
			return { root: "", layer: layer.name }
		}
		if (more.length > 0) {
			refuse(
				"GZ0105",
				at,
				`${info.kind} ${info.name} belongs to schema ${layer.name}, which the roots ${owners.map((o) => o.name).join(" and ")} each reach`
			)
		}
		return { root: owner.name, layer: layer.name }
	}
	let letCount = 0
	const lower: Lower = {
		ref: (target) => {
			const info = target.decl
			const holder = holders.at(-1) ?? { kind: "type", info }
			const at = holder.info.span
			const p = info.locus
			const unreached = (layer: SchemaInfo): void => {
				if (!inLayers.has(layer.name)) {
					refuse(
						"GZ0105",
						at,
						`${info.kind} ${info.name} belongs to schema ${layer.name}, no layer of ${top.name}`
					)
				} else if (holder.kind === "layer" && !reaches(holder.layer, layer.name)) {
					refuse(
						"GZ0105",
						at,
						`${info.kind} ${info.name} belongs to schema ${layer.name}, which schema ${holder.layer.name} does not reach`
					)
				}
			}
			switch (p.kind) {
				case "member": {
					const s = found.listing.get(info)
					if (s === undefined) {
						refuse(
							"GZ0105",
							at,
							`${info.kind} ${info.name} is listed by no schema: list it in its layer`
						)
					} else {
						unreached(s)
					}
					break
				}
				case "type":
					reachType(info, holder)
					break
				case "reads":
					if (!found.readers.some((r) => r.info === info)) {
						refuse(
							"GZ0105",
							at,
							`${info.kind} ${info.name} is referenced but no schema module exports it`
						)
					} else {
						unreached(p.layer)
					}
					break
				case "layer":
					break
			}
			return info.name
		},
		foreign: (target) => foreignOf(target.decl),
		recipients: (publication) => {
			const at = publication.decl.span
			const principals = found.grants.flatMap((g) =>
				g.given.kind === "granted" && g.given.publication.decl === publication.decl
					? g.given.principals
					: []
			)
			const recipientOf = (p: GrantTarget): D.Recipient =>
				isExternalPrincipal(p)
					? { installation: p.installation, principal: p.name }
					: { installation: foreignOf(p.decl).root, principal: p.decl.name }
			const seenRecipients = new Set<string>()
			const uniqueRecipients: Array<D.Recipient> = []
			for (const p of principals) {
				const rec = recipientOf(p)
				const key = `${rec.installation}\u0000${rec.principal}`
				if (!seenRecipients.has(key)) {
					seenRecipients.add(key)
					uniqueRecipients.push(rec)
				}
			}
			const [first, ...rest] = uniqueRecipients
			if (first === undefined) {
				refuse(
					"GZ0105",
					at,
					`publication ${publication.decl.name} is granted to no principal: export g.grant(${publication.decl.name}, [...]) from a module importing it and its readers`
				)
				return [{ installation: top.name, principal: publication.decl.name }]
			}
			return [first, ...rest]
		},
		spanned: (node, span) => {
			if (spans.has(node)) {
				return node
			}
			const own = { ...node }
			spans.set(own, span)
			return own
		},
		rows: (name) => ({ kind: "param", name }),
		fresh: (base) => {
			letCount += 1
			return `${base}__${letCount}`
		}
	}
	const lowerIn = (holder: Holder): ReadonlyArray<Lowered> => {
		if (holder.info.lowering.kind === "refused") {
			return []
		}
		holders.push(holder)
		const node = holder.info.lowering.lower(lower)
		holders.pop()
		return [node]
	}
	/** Each layer's lowered declarations: its members, then what reads it, each name once (sameDeclarations). */
	const kept = new Set<DeclInfo>()
	const lowered = new Map<string, Array<Lowered>>(
		layers.map((s) => [
			s.name,
			sameDeclarations(
				[
					...s.members.flatMap((m) =>
						found.listing.get(m.decl) === s
							? lowerIn({ kind: "layer", info: m.decl, layer: s }).map((x) => [m.decl, x] as const)
							: []
					),
					...[...readers].flatMap((info) =>
						info.locus.kind === "reads" && info.locus.layer.name === s.name
							? lowerIn({ kind: "layer", info, layer: s }).map((x) => [info, x] as const)
							: []
					)
				],
				refusals,
				kept
			)
		])
	)
	/** Named types: each lowered once (what it reaches, reached too), then listing in the lowest layer reaching it. */
	const typeNodes = new Map<DeclInfo, ReadonlyArray<Lowered>>()
	for (let next = [...typeReach.keys()].find((t) => !typeNodes.has(t)); next !== undefined;) {
		typeNodes.set(next, lowerIn({ kind: "type", info: next }))
		next = [...typeReach.keys()].find((t) => !typeNodes.has(t))
	}
	const typeLayers = typeLoci(typeReach, typeUsers, layers, closures, refusals)
	const emitted: Array<D.Export> = layers.flatMap((s) => {
		const module = found.layerModules.get(s)
		return module === undefined ? [] : [{ kind: "schema", name: s.name, module, export: s.name }]
	})
	for (const [info, nodes] of typeNodes) {
		const s = typeLayers.get(info)
		if (s !== undefined) {
			appendAll(lowered.get(s.name) ?? [], nodes)
			appendAll(emitted, exportOf(info, modulesOf(found, s)))
		}
	}
	for (const s of layers) {
		for (const m of s.members) {
			if (found.listing.get(m.decl) === s && kept.has(m.decl)) {
				appendAll(emitted, exportOf(m.decl, modulesOf(found, s)))
			}
		}
	}
	for (const r of found.readers) {
		if (readers.has(r.info) && kept.has(r.info)) {
			appendAll(emitted, exportOf(r.info, [r.module]))
		}
	}
	const schemaNodes = layers.map((s) => {
		const node = schemaOf(s, lowered.get(s.name) ?? [])
		spans.set(node, s.span)
		return node
	})
	const [first, ...rest] = schemaNodes
	if (first === undefined) {
		return []
	}
	const pgBindings: Array<D.PgSchemaBinding> = []
	for (const s of layers) {
		if (s.pgSchema.kind !== "shared" || s.pgSchema.pgSchema === s.name) {
			continue
		}
		const node: D.PgSchemaBinding = { layer: s.name, pgSchema: s.pgSchema.pgSchema }
		spans.set(node, s.pgSchema.span)
		pgBindings.push(node)
	}
	const [firstBinding, ...restBindings] = pgBindings
	const rawDescription: D.SemanticDesc =
		firstBinding === undefined
			? { root: top.name, schemas: [first, ...rest] }
			: { pgSchemas: [firstBinding, ...restBindings], root: top.name, schemas: [first, ...rest] }
	const sorted = sortDesc(rawDescription, (from, to) => {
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
		return []
	}
	return [
		{
			format: D.descFormat,
			version: D.descVersion,
			description: sorted.description,
			spans: spanTable(root, sorted.description, spans),
			emit: { exports: emitted }
		}
	]
}

/** A declaration's entry of the emit map, under its name, where the generated module names its kind. */
const exportOf = (info: DeclInfo, modules: ReadonlyArray<string>): ReadonlyArray<D.Export> => {
	const kind = info.kind
	return isDeclKind(kind)
		? modules.map((module) => ({ kind, name: info.name, module, export: info.name }))
		: []
}

/** The module exporting `s`, none where no module exports it (refused GZ0105 when the layers are reached). */
const modulesOf = (found: Found, s: SchemaInfo): ReadonlyArray<string> => {
	const module = found.layerModules.get(s)
	return module === undefined ? [] : [module]
}

/**
 * Each named type's layer: the lowest of the layers reaching it, directly or through the types reaching it, the one
 * every other lies above; a type two layers reach, neither below the other, is refused, naming both.
 */
const typeLoci = (
	typeReach: ReadonlyMap<DeclInfo, ReadonlySet<string>>,
	typeUsers: ReadonlyMap<DeclInfo, ReadonlySet<DeclInfo>>,
	layers: ReadonlyArray<SchemaInfo>,
	closures: ReadonlyMap<string, ReadonlySet<string>>,
	refusals: Array<Refusal>
): ReadonlyMap<DeclInfo, SchemaInfo> => {
	const byName = new Map(layers.map((s) => [s.name, s]))
	const reaching = new Map<DeclInfo, Set<string>>([...typeReach].map(([t, ls]) => [t, new Set(ls)]))
	for (let changed = true; changed;) {
		changed = false
		for (const [t, users] of typeUsers) {
			const into = reaching.get(t) ?? new Set<string>()
			for (const u of users) {
				for (const l of reaching.get(u) ?? []) {
					if (!into.has(l)) {
						into.add(l)
						changed = true
					}
				}
			}
			reaching.set(t, into)
		}
	}
	const listing = new Map<DeclInfo, SchemaInfo>()
	for (const [t, ls] of reaching) {
		const names = [...ls]
		const lowest = names.filter((l) => names.every((m) => closures.get(m)?.has(l) ?? false))
		const [only] = lowest
		const s = only === undefined ? undefined : byName.get(only)
		if (s !== undefined) {
			listing.set(t, s)
		} else {
			const [a = "", b = ""] = names.toSorted(compareCodePoints)
			refusals.push({
				code: "GZ0104",
				span: t.span,
				message: `${t.kind} ${t.name} is reached from schema ${a} and schema ${b}, neither below the other: use it in a layer below both`
			})
		}
	}
	return listing
}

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
	const snapshots: Array<D.Snapshot> = []
	const updatePrograms: Array<D.UpdateProgram> = []
	const principals: Array<D.Principal> = []
	const loginRoles: Array<D.LoginRole> = []
	const endpoints: Array<D.Endpoint> = []
	const flows: Array<D.Flow> = []
	const watches: Array<D.Watch> = []
	const psqlLogins: Array<D.PsqlLogin> = []
	const publications: Array<D.Publication> = []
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
			case "query":
				queries.push(x.node)
				break
			case "snapshot":
				snapshots.push(x.node)
				break
			case "updateProgram":
				updatePrograms.push(x.node)
				break
			case "principal":
				principals.push(x.node)
				appendAll(policies, x.policies)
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
			case "watch":
				watches.push(x.node)
				break
			case "psqlLogin":
				psqlLogins.push(x.node)
				break
			case "publication":
				publications.push(x.node)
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
		snapshots,
		updatePrograms,
		principals,
		loginRoles,
		psqlLogins,
		publications,
		endpoints,
		flows,
		watches
	}
}

const spanTable = (
	root: string,
	description: D.SemanticDesc,
	spans: ReadonlyMap<object, SourceSpan>
): D.SpanTable => {
	const at = preorder(descShape, description).flatMap((node, n) => {
		const s = spans.get(node)
		return s === undefined
			? []
			: [{ n, file: fromRoot(root, s.file), line: s.line, column: s.column }]
	})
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
