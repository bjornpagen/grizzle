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

export const childrenOf = (n: AstNode): ReadonlyArray<AstNode> =>
	Object.entries(n).flatMap(([k, v]: readonly [string, unknown]) =>
		k === "parent" ? [] : Array.isArray(v) ? v.filter(isNode) : isNode(v) ? [v] : []
	)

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
