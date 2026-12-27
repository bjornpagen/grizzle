/**
 * What optional-members.test.ts reads: every module of a package's source, and the members of it that state a value
 * that may be absent as an Option.
 *
 * Nothing of grizzle means "maybe a value" (AGENTS.md, "No optional"): no field, parameter or record member of a
 * package's source holds an Option, Effect's or any other, at any depth of its type (a field holding an Effect of an
 * Option, a record of Options, a parameter of a callback's Option among them), and no type alias names one, so no
 * member can hold an Option by another name. An absence is a sum type whose arms name its states, or the reader reads
 * the relation that holds the fact. What a function answers stands apart: a lookup's result, an Option its caller
 * consumes at once (a parse, a find), is a return, never a member, and so is a local's.
 *
 * Each module is read by the native parser (scripts/dev/shared/native-syntax.ts), so a member is what TypeScript
 * parses as one: a property of an interface, a type literal or a class, a parameter, an index signature's or a mapped
 * type's value, a type alias's body. A function's return type and a variable's annotation are a return's and a local's,
 * read only for the members they spell (a returned record's fields are fields).
 */
import { regex } from "arkregex"
import { Array as Arr, Effect, String as Str } from "effect"
import * as ts from "typescript/ast"
import { withNativeSyntax } from "#scripts/dev/shared/native-syntax.ts"
import { directoryNames, fileText, joinPath } from "#test/support/files.ts"

/** A module of a package's source: a TypeScript file under packages/<name>/src, a declaration file apart. */
const isSource = (file: string): boolean =>
	regex("^packages/[^/]+/src/.+\\.ts$").test(file) && !Str.endsWith(".d.ts")(file)

/**
 * Every module under the directory `dir`, at every depth, by its path from the repository's root (`prefix` is `dir`'s).
 * An entry whose name holds no dot is a directory and is read in turn; no entry is `stat`ed, so a verdict caches on
 * the directories' listings. A directory that cannot be listed is a defect, never an empty one: a ban judged over the
 * modules a failed read left out would hold nothing of them.
 */
const collectSources = (dir: string, prefix: string): Effect.Effect<ReadonlyArray<string>> =>
	Effect.gen(function* () {
		const entries = yield* Effect.orDie(directoryNames(dir))
		const found: Array<string> = []
		for (const entry of entries) {
			const rel = `${prefix}/${entry}`
			if (Str.endsWith(".ts")(entry)) {
				if (isSource(rel)) {
					found.push(rel)
				}
			} else if (!Str.includes(".")(entry)) {
				const nested = yield* collectSources(joinPath(dir, entry), rel)
				for (const item of nested) {
					found.push(item)
				}
			}
		}
		return found
	})

/** Every module of every package's source under `checkout/packages`, sorted, read inside `check()` so verdicts cache. */
const sourceModulesOf = (checkout: string): Effect.Effect<ReadonlyArray<string>> =>
	Effect.gen(function* () {
		const packagesDir = joinPath(checkout, "packages")
		const found: Array<string> = []
		for (const name of yield* Effect.orDie(directoryNames(packagesDir))) {
			const nested = yield* collectSources(
				joinPath(packagesDir, name, "src"),
				`packages/${name}/src`
			)
			for (const item of nested) {
				found.push(item)
			}
		}
		return Arr.sort(found, Str.Order)
	})

/** Whether `name` is a reference to an Option type: `Option`, or `Option` qualified by any namespace (`Option.Option`). */
const namesOption = (name: ts.EntityName): boolean =>
	ts.isIdentifier(name) ? name.text === "Option" : name.right.text === "Option"

/** Where a type node stands: in a member, by its description, or in a return or a local, where an Option may stand. */
type Standing = { readonly kind: "member"; readonly what: string } | { readonly kind: "free" }

const free: Standing = { kind: "free" }

/** The text a name reads as. */
const nameText = (name: ts.Node, sourceFile: ts.SourceFile): string =>
	Str.trim(name.getText(sourceFile))

/** The 1-based line of `node` in its module. */
const lineOf = (node: ts.Node, sourceFile: ts.SourceFile): number =>
	sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1

/**
 * The standing a node's children stand in: a member's type is a member's standing, a function's return type and a variable's
 * annotation are free (optionalMembersIn), and any other node passes its own standing on.
 */
const membersOf = (node: ts.Node, standing: Standing, sourceFile: ts.SourceFile): Standing => {
	if (ts.isPropertySignatureDeclaration(node) || ts.isPropertyDeclaration(node)) {
		return { kind: "member", what: `field ${nameText(node.name, sourceFile)}` }
	}
	if (ts.isParameterDeclaration(node)) {
		return { kind: "member", what: `parameter ${nameText(node.name, sourceFile)}` }
	}
	if (ts.isIndexSignatureDeclaration(node) || ts.isMappedTypeNode(node)) {
		return { kind: "member", what: "record member" }
	}
	if (ts.isTypeAliasDeclaration(node)) {
		return { kind: "member", what: `type alias ${nameText(node.name, sourceFile)}` }
	}
	return standing
}

/**
 * What `node` is where a caller may leave it out: a property or a method signature marked `?`, a parameter marked
 * `?`, or a mapped type's members marked `?` or `+?` (its `-?` makes them required); none where it is no such member.
 */
const leftOutOf = (node: ts.Node, sourceFile: ts.SourceFile): ReadonlyArray<string> => {
	if (ts.isPropertySignatureDeclaration(node) || ts.isPropertyDeclaration(node)) {
		return node.postfixToken?.kind === ts.SyntaxKind.QuestionToken
			? [`field ${nameText(node.name, sourceFile)}`]
			: []
	}
	if (ts.isMethodSignatureDeclaration(node)) {
		return node.postfixToken?.kind === ts.SyntaxKind.QuestionToken
			? [`method ${nameText(node.name, sourceFile)}`]
			: []
	}
	if (ts.isParameterDeclaration(node)) {
		return node.questionToken === undefined ? [] : [`parameter ${nameText(node.name, sourceFile)}`]
	}
	if (ts.isMappedTypeNode(node)) {
		return node.questionToken === undefined || node.questionToken.kind === ts.SyntaxKind.MinusToken
			? []
			: ["record member"]
	}
	return []
}

/** Whether `node` names an Option type: a reference to one, or an import type of one (`import("effect").Option.Option`). */
const isOptionType = (node: ts.Node): boolean =>
	(ts.isTypeReferenceNode(node) && namesOption(node.typeName)) ||
	(ts.isImportTypeNode(node) && node.qualifier !== undefined && namesOption(node.qualifier))

/** The members of `sourceFile` that may be absent, each by its module, its line and what it is. */
const optionalMembersIn = (file: string, sourceFile: ts.SourceFile): ReadonlyArray<string> => {
	const found: Array<string> = []
	const visit = (node: ts.Node, standing: Standing): void => {
		if (standing.kind === "member" && isOptionType(node)) {
			found.push(
				`${file}:${lineOf(node, sourceFile)}: ${standing.what} holds an Option, a value that may be absent`
			)
		}
		if (standing.kind === "member" && node.kind === ts.SyntaxKind.UndefinedKeyword) {
			found.push(
				`${file}:${lineOf(node, sourceFile)}: ${standing.what} holds undefined, a value that may be absent`
			)
		}
		for (const what of leftOutOf(node, sourceFile)) {
			found.push(
				`${file}:${lineOf(node, sourceFile)}: ${what} is optional (?), a value that may be absent`
			)
		}
		const own = membersOf(node, standing, sourceFile)
		const returned = ts.isFunctionLike(node) ? node.type : undefined
		const annotated = ts.isVariableDeclaration(node) ? node.type : undefined
		node.forEachChild((child) => {
			visit(child, child === returned || child === annotated ? free : own)
		})
	}
	visit(sourceFile, free)
	return found
}

/**
 * Every Option-typed member across every package's source under `checkout`, each by its module,
 * its line and what it is.
 */
export const optionalMembersOf = (checkout: string) =>
	Effect.gen(function* () {
		const modules = yield* sourceModulesOf(checkout)
		const inputs = yield* Effect.forEach(modules, (file) =>
			Effect.map(fileText(joinPath(checkout, file)), (text) => ({ file, text }))
		)
		return withNativeSyntax(inputs, (sources) =>
			Arr.flatMap(sources, (source) => optionalMembersIn(source.file, source.sourceFile))
		)
	})
