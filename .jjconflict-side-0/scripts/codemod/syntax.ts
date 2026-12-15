/**
 * The modules the codemod reads, as the repository parses TypeScript: TypeScript 7's native parser
 * (scripts/dev/shared/native-syntax.ts), one compiler session for every module of a run. Each tree is laid out as
 * the ESTree shape rewrite.ts and project.ts walk (`CallExpression` with `callee` and `arguments`, `MemberExpression`,
 * `Property`, `Literal`, ...): only the nodes they read take their ESTree names; every other node keeps its syntax
 * kind's name and its children in order, and a type is a leaf (`TSType`), which no rewrite enters. Offsets are the
 * text's UTF-16 indices, a node starting at its first token (a statement's `docStart` at its leading JSDoc).
 */

import * as ts from "typescript/ast"
import type { AstNode } from "#scripts/codemod/ast.ts"
import { withNativeSyntax } from "#scripts/dev/shared/native-syntax.ts"

/** A module to read: its path and its text. */
export interface ModuleText {
	readonly file: string
	readonly text: string
}

/** A module read: its tree, or none where the parser reports a syntax error. */
export interface ModuleTree extends ModuleText {
	readonly tree: AstNode | undefined
}

type Fields = Readonly<
	Record<string, AstNode | ReadonlyArray<AstNode> | string | number | bigint | boolean>
>

const layOut = (sf: ts.SourceFile): AstNode => {
	const nodeAt = (n: ts.Node, type: string, fields: Fields, start: number): AstNode => ({
		type,
		start,
		end: n.end,
		...fields
	})
	const node = (n: ts.Node, type: string, fields: Fields): AstNode =>
		nodeAt(n, type, fields, n.getStart(sf))
	const list = (ns: ReadonlyArray<ts.Node> | undefined): ReadonlyArray<AstNode> =>
		(ns ?? []).map(of)
	const pattern = (n: ts.BindingName | undefined): AstNode =>
		n === undefined ? { type: "Elided", start: 0, end: 0 } : of(n)
	const param = (p: ts.ParameterDeclaration): AstNode => {
		const name = p.name
		const base = ts.isIdentifier(name)
			? nodeAt(p, "Identifier", { name: name.text }, name.getStart(sf))
			: pattern(name)
		const withDefault =
			p.initializer === undefined
				? base
				: node(p, "AssignmentPattern", { left: base, right: of(p.initializer) })
		return p.dotDotDotToken === undefined
			? withDefault
			: node(p, "RestElement", { argument: withDefault })
	}
	const of = (n: ts.Node): AstNode => {
		if (ts.isTypeNode(n)) {
			return node(n, "TSType", {})
		}
		if (ts.isSourceFile(n)) {
			return nodeAt(n, "Program", { body: list(n.statements) }, 0)
		}
		if (ts.isIdentifier(n)) {
			return node(n, "Identifier", { name: n.text })
		}
		if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) {
			return node(n, "Literal", { value: n.text })
		}
		if (ts.isNumericLiteral(n)) {
			return node(n, "Literal", { value: Number(n.text) })
		}
		if (ts.isBigIntLiteral(n)) {
			return node(n, "Literal", { value: BigInt(n.text.slice(0, -1)) })
		}
		if (n.kind === ts.SyntaxKind.TrueKeyword || n.kind === ts.SyntaxKind.FalseKeyword) {
			return node(n, "Literal", { value: n.kind === ts.SyntaxKind.TrueKeyword })
		}
		if (ts.isImportDeclaration(n)) {
			const clause = n.importClause
			const bindings = clause?.namedBindings
			const named =
				bindings === undefined
					? []
					: ts.isNamespaceImport(bindings)
						? [node(bindings, "ImportNamespaceSpecifier", { local: of(bindings.name) })]
						: bindings.elements.map((e) =>
								node(e, "ImportSpecifier", {
									local: of(e.name),
									imported: of(e.propertyName ?? e.name),
									typeOnly: e.isTypeOnly
								})
							)
			const specifiers = [
				...(clause?.name === undefined
					? []
					: [node(clause.name, "ImportDefaultSpecifier", { local: of(clause.name) })]),
				...named
			]
			return node(n, "ImportDeclaration", {
				source: of(n.moduleSpecifier),
				specifiers,
				typeOnly: clause?.phaseModifier === ts.SyntaxKind.TypeKeyword
			})
		}
		if (ts.isVariableStatement(n)) {
			const docStart = n.getStart(sf, true)
			const declaration = node(n, "VariableDeclaration", {
				declarations: list(n.declarationList.declarations),
				docStart
			})
			const exported = (n.modifiers ?? []).some((m) => m.kind === ts.SyntaxKind.ExportKeyword)
			return exported ? node(n, "ExportNamedDeclaration", { declaration, docStart }) : declaration
		}
		if (ts.isVariableDeclaration(n)) {
			return node(n, "VariableDeclarator", {
				id: pattern(n.name),
				...(n.initializer === undefined ? {} : { init: of(n.initializer) })
			})
		}
		if (ts.isCallExpression(n)) {
			return node(n, "CallExpression", { callee: of(n.expression), arguments: list(n.arguments) })
		}
		if (ts.isPropertyAccessExpression(n)) {
			return node(n, "MemberExpression", {
				object: of(n.expression),
				property: of(n.name),
				computed: false
			})
		}
		if (ts.isElementAccessExpression(n)) {
			return node(n, "MemberExpression", {
				object: of(n.expression),
				property: of(n.argumentExpression),
				computed: true
			})
		}
		if (ts.isArrowFunction(n) || ts.isFunctionExpression(n)) {
			return node(n, ts.isArrowFunction(n) ? "ArrowFunctionExpression" : "FunctionExpression", {
				params: n.parameters.map(param),
				body: of(n.body)
			})
		}
		if (ts.isBlock(n)) {
			return node(n, "BlockStatement", { body: list(n.statements) })
		}
		if (ts.isReturnStatement(n)) {
			return node(
				n,
				"ReturnStatement",
				n.expression === undefined ? {} : { argument: of(n.expression) }
			)
		}
		if (ts.isObjectLiteralExpression(n)) {
			return node(n, "ObjectExpression", { properties: list(n.properties) })
		}
		if (ts.isPropertyAssignment(n)) {
			return node(n, "Property", {
				key: of(n.name),
				value: of(n.initializer),
				shorthand: false,
				computed: ts.isComputedPropertyName(n.name)
			})
		}
		if (ts.isShorthandPropertyAssignment(n)) {
			const id = of(n.name)
			return node(n, "Property", { key: id, value: id, shorthand: true, computed: false })
		}
		if (ts.isSpreadAssignment(n) || ts.isSpreadElement(n)) {
			return node(n, "SpreadElement", { argument: of(n.expression) })
		}
		if (ts.isArrayLiteralExpression(n)) {
			return node(n, "ArrayExpression", { elements: list(n.elements) })
		}
		if (ts.isParenthesizedExpression(n)) {
			return node(n, "ParenthesizedExpression", { expression: of(n.expression) })
		}
		if (ts.isAsExpression(n)) {
			return node(n, "TSAsExpression", { expression: of(n.expression) })
		}
		if (ts.isSatisfiesExpression(n)) {
			return node(n, "TSSatisfiesExpression", { expression: of(n.expression) })
		}
		if (ts.isObjectBindingPattern(n)) {
			return node(n, "ObjectPattern", {
				properties: n.elements.map((e) => {
					const value =
						e.initializer === undefined
							? pattern(e.name)
							: node(e, "AssignmentPattern", { left: pattern(e.name), right: of(e.initializer) })
					return e.dotDotDotToken === undefined
						? node(e, "Property", {
								key: e.propertyName === undefined ? value : of(e.propertyName),
								value,
								shorthand: e.propertyName === undefined,
								computed: false
							})
						: node(e, "RestElement", { argument: value })
				})
			})
		}
		if (ts.isArrayBindingPattern(n)) {
			return node(n, "ArrayPattern", {
				elements: n.elements.flatMap((e) =>
					ts.isBindingElement(e)
						? [
								e.dotDotDotToken === undefined
									? pattern(e.name)
									: node(e, "RestElement", { argument: pattern(e.name) })
							]
						: []
				)
			})
		}
		const children: Array<AstNode> = []
		n.forEachChild((c) => {
			children.push(of(c))
		})
		return node(n, ts.SyntaxKind[n.kind], { children })
	}
	return of(sf)
}

/** Reads every module in one compiler session; a module with a syntax error has no tree. */
export const treesOf = (modules: ReadonlyArray<ModuleText>): ReadonlyArray<ModuleTree> =>
	modules.length === 0
		? []
		: withNativeSyntax(modules, (sources) =>
				sources.map((s) => ({
					file: s.file,
					text: s.text,
					tree: s.diagnostics.length > 0 ? undefined : layOut(s.sourceFile)
				}))
			)
