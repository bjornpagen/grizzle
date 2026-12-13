/**
 * The shape of each file grizzle reads back, as core/format-version.ts recordShapes states it: the SHA-256 digest of
 * the structure of the type the file holds (a committed snapshot's, deploy/snapshot/types.ts SnapshotLayout, its two
 * files as they lie, each member in the file that holds it; a meta.json's, the meta it seals,
 * deploy/render/folder.ts MigrationMeta; a served file's, served/forms.ts ServedFile), resolved by the TypeScript
 * compiler's checker (typescript/sync) over the engine's project.
 *
 * The type is read as a graph: each type the file reaches is a node, labelled by its kind (a literal by its text, a
 * primitive by its name, a union, an intersection, a tuple by its readonliness and element flags, a collection by its
 * name, an object by its call signatures' count), its edges each member's type by the member's name, an optional member
 * marked `?`, each index signature's value by its key, each tuple element and type argument by its position, and each
 * union's and intersection's members unordered. The graph is minimized by partition refinement, so two types of one
 * structure are one class whatever their names, their comments and their declarations' order, and a recursive type is
 * finite; the digest is that of the root's class and every class's label and edges, sorted. So any change of a member,
 * its type or its optionality anywhere the file reaches changes it, and nothing else does.
 *
 * The graph itself, each type by the checker's id for it (typeGraphsOf), is what a served file's declared members are
 * read off (test/support/served-members.ts undeclaredMembers).
 */

import type { Need } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Order, Record as Rec, String as Str } from "effect"
import { API, type Project, SymbolFlags, type Type, TypeFlags } from "typescript/sync"
import type { FormattedFile } from "#compiler/core/format.ts"
import { sha256Hex } from "#compiler/core/sha256.ts"
import { fixtureNeedBudget } from "#test/support/budgets.ts"
import { repoRoot } from "#test/support/files.ts"

/** A node of a file's type graph as its shape reads it: its label, whether its edges' order is its own, and its edges. */
interface ShapeNode {
	readonly label: string
	readonly ordered: boolean
	readonly edges: ReadonlyArray<readonly [label: string, to: number]>
}

/** A member of an object type: its name, the checker's per-run number left out (stableName), and its type. */
interface TypeMember {
	readonly name: string
	readonly optional: boolean
	readonly type: number
}

/**
 * A type the file reaches, as the checker resolves it, each type it reaches by the checker's id for it: a literal by its
 * text, a primitive by its name, a union's or an intersection's members, a type parameter, a tuple by its readonliness,
 * its elements' flags and its elements, a collection by its name and its type arguments, an object by its call
 * signatures' count, its members and its index signatures' values by their keys' text (`text` the checker's text of
 * it, which names it where a reader is told of it), or any other type by its text.
 */
export type TypeNode =
	| { readonly kind: "literal"; readonly text: string }
	| { readonly kind: "primitive"; readonly name: string }
	| { readonly kind: "union" | "intersection"; readonly members: ReadonlyArray<number> }
	| { readonly kind: "type parameter" }
	| {
			readonly kind: "tuple"
			readonly readonly: boolean
			readonly flags: ReadonlyArray<number>
			readonly elements: ReadonlyArray<number>
	  }
	| { readonly kind: "collection"; readonly name: string; readonly args: ReadonlyArray<number> }
	| {
			readonly kind: "object"
			readonly text: string
			readonly calls: number
			readonly members: ReadonlyArray<TypeMember>
			readonly indexes: ReadonlyArray<{ readonly key: string; readonly type: number }>
	  }
	| { readonly kind: "other"; readonly text: string }

/** A file's type graph: the id of its root type, and every type it reaches by its id. */
export interface TypeGraph {
	readonly root: number
	readonly nodes: ReadonlyMap<number, TypeNode>
}

/** Each formatted file's type: the module that declares it, within the engine's sources, and its name. */
const rootOf: {
	readonly [F in FormattedFile]: { readonly module: string; readonly name: string }
} = {
	snapshot: { module: "deploy/snapshot/types.ts", name: "SnapshotLayout" },
	meta: { module: "deploy/render/folder.ts", name: "MigrationMeta" },
	served: { module: "served/forms.ts", name: "ServedFile" },
	load: { module: "load/served.ts", name: "ServedLoad" },
	openapi: { module: "live/document.ts", name: "DocumentWire" },
	mcp: { module: "live/catalogue.ts", name: "McpCatalogue" }
}

/** The flags of a type printed by its intrinsic name. */
const primitive =
	TypeFlags.Any |
	TypeFlags.Unknown |
	TypeFlags.String |
	TypeFlags.Number |
	TypeFlags.Boolean |
	TypeFlags.BigInt |
	TypeFlags.ESSymbol |
	TypeFlags.Void |
	TypeFlags.Undefined |
	TypeFlags.Null |
	TypeFlags.Never |
	TypeFlags.NonPrimitive

/** The flags of a type printed by its text. */
const literal =
	TypeFlags.StringLiteral |
	TypeFlags.NumberLiteral |
	TypeFlags.BigIntLiteral |
	TypeFlags.BooleanLiteral |
	TypeFlags.UniqueESSymbol |
	TypeFlags.EnumLiteral

/** The collections a type argument types, by their names. */
const collections: ReadonlySet<string> = new Set([
	"Array",
	"ReadonlyArray",
	"Map",
	"ReadonlyMap",
	"Set",
	"ReadonlySet"
])

/** Whether `type` carries any of `flags`. */
const carries = (type: Type, flags: number): boolean => (type.flags & flags) !== 0

/**
 * A symbol's name with the checker's per-run number left out: a unique symbol's key's (`__@name@<n>`) and a private
 * field's (`__#<n>@#name`).
 */
const stableName = (name: string): string => {
	if (Str.startsWith("__#")(name)) {
		return Option.match(Str.indexOf("@")(name), {
			onNone: () => name,
			onSome: (at) => `__#${Str.slice(at)(name)}`
		})
	}
	return Str.startsWith("__@")(name)
		? Option.match(Str.lastIndexOf("@")(name), {
				onNone: () => name,
				onSome: (at) => (at > 2 ? Str.slice(0, at)(name) : name)
			})
		: name
}

/** The SHA-256 digest of a text, as lowercase hex. */
const digestOf = (text: string): string => sha256Hex(new TextEncoder().encode(text))

/** Texts in code-unit order. */
const sortedTexts = (texts: ReadonlyArray<string>): ReadonlyArray<string> =>
	Arr.sort(texts, Order.String)

/**
 * Each formatted file's type graph as the engine at `engine` (its package directory) declares it (see the module's
 * doc), all read from one checker over the engine's project: the project is opened once, never once a file.
 */
export const typeGraphsOf = (engine: string): { readonly [F in FormattedFile]: TypeGraph } => {
	const api = new API({ cwd: engine })
	const project = api
		.createSnapshot({ openProjects: [`${engine}/tsconfig.json`] })
		.getConfiguredProject(`${engine}/tsconfig.json`)
	if (project === undefined) {
		throw new Error(`no project at ${engine}/tsconfig.json`)
	}
	const graphs = Rec.map(rootOf, (root) => typeGraphIn(project, engine, root))
	api.close()
	return graphs
}

/** The type graph of the type `name` the engine's module `module` exports, as `project`'s checker resolves it. */
const typeGraphIn = (
	project: Project,
	engine: string,
	{ module, name }: { readonly module: string; readonly name: string }
): TypeGraph => {
	const checker = project.checker
	const source = project.program.getSourceFile(`${engine}/src/${module}`)
	const moduleSymbol = source === undefined ? undefined : checker.getSymbolAtLocation(source)
	const declared =
		moduleSymbol === undefined
			? undefined
			: Option.getOrUndefined(
					Arr.findFirst(checker.getExportsOfModule(moduleSymbol), (s) => s.name === name)
				)
	if (declared === undefined) {
		throw new Error(`${module} exports no ${name}`)
	}
	const root = checker.getDeclaredTypeOfSymbol(declared)
	const nodes = new Map<number, TypeNode>()
	const pending: Array<Type> = [root]
	/** The node of `type`, pending until it is read. */
	const to = (type: Type | undefined): number => {
		if (type === undefined) {
			throw new Error(`a member ${name} reaches has no type the checker gives`)
		}
		if (!nodes.has(type.id)) {
			pending.push(type)
		}
		return type.id
	}
	/** The node `type` is (see the module's doc). */
	const nodeOf = (type: Type): TypeNode => {
		if (carries(type, literal)) {
			return { kind: "literal", text: stableName(checker.typeToString(type)) }
		}
		if (carries(type, primitive)) {
			return { kind: "primitive", name: checker.typeToString(type) }
		}
		if (type.isUnionType() || type.isIntersectionType()) {
			return {
				kind: type.isUnionType() ? "union" : "intersection",
				members: Arr.map(type.getTypes(), to)
			}
		}
		if (type.isTypeParameter()) {
			return { kind: "type parameter" }
		}
		if (type.isTypeReference()) {
			const target = type.getTarget()
			const collection = target.getSymbol()?.name ?? ""
			if (target.isTupleTypeTarget()) {
				return {
					kind: "tuple",
					readonly: target.readonly,
					flags: target.elementFlags,
					elements: Arr.map(checker.getTypeArguments(type), to)
				}
			}
			if (collections.has(collection)) {
				return {
					kind: "collection",
					name: collection,
					args: Arr.map(checker.getTypeArguments(type), to)
				}
			}
		}
		if (type.isObjectType()) {
			return {
				kind: "object",
				text: checker.typeToString(type),
				calls: checker.getSignaturesOfType(type, 0).length,
				members: Arr.map(checker.getPropertiesOfType(type), (p) => ({
					name: stableName(p.name),
					optional: (p.flags & SymbolFlags.Optional) !== 0,
					type: to(checker.getTypeOfSymbol(p))
				})),
				indexes: Arr.map(checker.getIndexInfosOfType(type), (i) => ({
					key: checker.typeToString(i.keyType),
					type: to(i.valueType)
				}))
			}
		}
		return { kind: "other", text: stableName(checker.typeToString(type)) }
	}
	for (let type = pending.pop(); type !== undefined; type = pending.pop()) {
		if (!nodes.has(type.id)) {
			nodes.set(type.id, nodeOf(type))
		}
	}
	return { root: root.id, nodes }
}

/** The elements of a tuple or the type arguments of a collection, by position. */
const positional = (args: ReadonlyArray<number>) => Arr.map(args, (a, i) => [String(i), a] as const)

/** A type as the shape reads it (see the module's doc): its label, and its edges, unordered for a union's members. */
const shapeNodeOf = (node: TypeNode): ShapeNode => {
	switch (node.kind) {
		case "literal":
			return { label: `literal ${node.text}`, ordered: true, edges: [] }
		case "primitive":
			return { label: `primitive ${node.name}`, ordered: true, edges: [] }
		case "union":
		case "intersection": {
			const mark = node.kind === "union" ? "|" : "&"
			return {
				label: node.kind,
				ordered: false,
				edges: Arr.map(node.members, (member) => [mark, member] as const)
			}
		}
		case "type parameter":
			return { label: "type parameter", ordered: true, edges: [] }
		case "tuple":
			return {
				label: `tuple ${node.readonly ? "readonly" : "mutable"} ${Arr.join(Arr.map(node.flags, String), ",")}`,
				ordered: true,
				edges: positional(node.elements)
			}
		case "collection":
			return { label: `collection ${node.name}`, ordered: true, edges: positional(node.args) }
		case "object":
			return {
				label: `object, ${node.calls} call signatures`,
				ordered: true,
				edges: Arr.sort(
					[
						...Arr.map(node.members, (m) => [`${m.name}${m.optional ? "?" : ""}`, m.type] as const),
						...Arr.map(node.indexes, (i) => [`[${i.key}]`, i.type] as const)
					],
					Order.mapInput(Order.String, (edge: readonly [string, number]) => edge[0])
				)
			}
		case "other":
			return { label: `other ${node.text}`, ordered: true, edges: [] }
	}
}

/** Each formatted file's shape, by the file. */
type RecordShapes = { readonly [F in FormattedFile]: string }

/**
 * Each formatted file's shape as the engine at `engine` (its package directory) declares it: the digest of its type's
 * graph, minimized (see the module's doc), every file's from one checker over the engine's project (typeGraphsOf).
 */
const recordShapesOf = (engine: string): RecordShapes => Rec.map(typeGraphsOf(engine), shapeOfGraph)

/**
 * The engine's record shapes as a need (recordShapesOf over the checkout's engine): read once per worker, its project
 * opened once there, and every case of a property that compares a file's shape reads them.
 */
export const engineShapes = {
	key: "test/support/record-shape.ts engineShapes",
	budget: fixtureNeedBudget,
	runNeeds: [],
	open: Effect.sync(() => Effect.succeed(recordShapesOf(`${repoRoot}packages/engine`)))
} as const satisfies Need<RecordShapes>

/** The digest of a type graph minimized (see the module's doc). */
const shapeOfGraph = (graph: TypeGraph): string => {
	const nodes = new Map(Arr.map([...graph.nodes], ([id, node]) => [id, shapeNodeOf(node)] as const))
	/** A node's signature under `classOf`: its label and its edges' classes, unordered where its edges are. */
	const signature = (node: ShapeNode, classOf: ReadonlyMap<number, string>): string => {
		const edges = Arr.map(node.edges, ([label, at]) => `${label}=${classOf.get(at) ?? ""}`)
		return `${node.label}(${Arr.join(node.ordered ? edges : sortedTexts(edges), ",")})`
	}
	let classOf: ReadonlyMap<number, string> = new Map(
		Arr.map([...nodes], ([id, node]) => [id, digestOf(node.label)] as const)
	)
	let classes = new Set(classOf.values()).size
	for (const _ of nodes) {
		const refined: ReadonlyMap<number, string> = new Map(
			Arr.map([...nodes], ([id, node]) => [id, digestOf(signature(node, classOf))] as const)
		)
		const count = new Set(refined.values()).size
		classOf = refined
		if (count === classes) {
			break
		}
		classes = count
	}
	const quotient = new Set(
		Arr.map([...nodes], ([id, node]) => `${classOf.get(id) ?? ""}:${signature(node, classOf)}`)
	)
	return digestOf(`${classOf.get(graph.root) ?? ""}\n${Arr.join(sortedTexts([...quotient]), "\n")}`)
}
