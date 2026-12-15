/**
 * The trees the codemod walks (syntax.ts lays them out): each node its type, its text's offsets, and its fields, read
 * by name. A field that holds no node reads as none, so a walk never assumes a shape the parser did not give.
 */

export interface AstNode {
	readonly type: string
	readonly start: number
	readonly end: number
}

export const isNode = (v: unknown): v is AstNode =>
	typeof v === "object" && v !== null && typeof Reflect.get(v, "type") === "string"

export const child = (n: AstNode, k: string): AstNode | undefined => {
	const v: unknown = Reflect.get(n, k)
	return isNode(v) ? v : undefined
}

export const childList = (n: AstNode, k: string): ReadonlyArray<AstNode> => {
	const v: unknown = Reflect.get(n, k)
	return Array.isArray(v) ? v.filter(isNode) : []
}

export const textOf = (n: AstNode, k: string): string | undefined => {
	const v: unknown = Reflect.get(n, k)
	return typeof v === "string" ? v : undefined
}

/** A node's children in order, each once: a shorthand property's key is its value. */
export const childrenOf = (n: AstNode): ReadonlyArray<AstNode> => [
	...new Set(
		Object.entries(n).flatMap(([k, v]: readonly [string, unknown]) =>
			k === "parent" ? [] : Array.isArray(v) ? v.filter(isNode) : isNode(v) ? [v] : []
		)
	)
]

/** A string literal's value. */
export const stringValue = (n: AstNode | undefined): string | undefined =>
	n?.type === "Literal"
		? typeof Reflect.get(n, "value") === "string"
			? textOf(n, "value")
			: undefined
		: undefined

export const identName = (n: AstNode | undefined): string | undefined =>
	n?.type === "Identifier" ? textOf(n, "name") : undefined

/** A member access's property name, where it is a plain one. */
export const memberName = (n: AstNode | undefined): string | undefined =>
	n?.type === "MemberExpression" && Reflect.get(n, "computed") === false
		? identName(child(n, "property"))
		: undefined

/** Through `as` and `satisfies`: the expression they type. */
export const bare = (n: AstNode | undefined): AstNode | undefined =>
	n !== undefined && (n.type === "TSAsExpression" || n.type === "TSSatisfiesExpression")
		? bare(child(n, "expression"))
		: n

/**
 * An object literal's fields, by name, each its value: through a module constant it names (`courseFields`) and the
 * spreads of constants it holds (`{ ...section, at }`), `constant` resolving a name; none where a field is computed.
 */
export const objectFields = (
	n: AstNode | undefined,
	constant: (name: string) => AstNode | undefined
): ReadonlyArray<readonly [string, AstNode]> | undefined => {
	const id = identName(n)
	const object = bare(id === undefined ? n : constant(id))
	if (object?.type !== "ObjectExpression") {
		return undefined
	}
	const out: Array<readonly [string, AstNode]> = []
	for (const p of childList(object, "properties")) {
		if (p.type === "SpreadElement") {
			const spread = objectFields(child(p, "argument"), constant)
			if (spread === undefined) {
				return undefined
			}
			for (const field of spread) {
				out.push(field)
			}
			continue
		}
		const k = child(p, "key")
		const name = identName(k) ?? stringValue(k)
		const value = child(p, "value")
		if (
			p.type !== "Property" ||
			Reflect.get(p, "computed") === true ||
			name === undefined ||
			value === undefined
		) {
			return undefined
		}
		out.push([name, value])
	}
	return out
}
