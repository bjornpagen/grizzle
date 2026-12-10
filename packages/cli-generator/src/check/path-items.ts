import type { Json } from "@bjornpagen/grizzle-text/utf8"
import { regex } from "arkregex"
import { Array as Arr, Effect, Option, Predicate, Record, Result, String as Str } from "effect"
import { documentScope, elementScope, makeDiagnostic } from "#model/diagnostic.ts"
import type { Advice, Diagnostic, DiagnosticOperation, DiagnosticScope } from "#model/diagnostic.ts"
import { isArray, isObject, nodeAt, stringMember } from "#model/json-tree.ts"
import type { JsonObject } from "#model/json-tree.ts"
import { methodMembers } from "#model/path-item.ts"
import { formatPointer, isPointerWithin, parsePointerResult } from "#model/pointer.ts"
import { patchVersion, specSectionUrl } from "#model/spec-section.ts"
import { keyOf } from "#resolve/canonical.ts"
import type { CanonicalKey } from "#resolve/canonical.ts"
import type { Resolution } from "#resolve/index.ts"

/**
 * An object and where it sits: the document of the set that holds it, and its pointer there.
 */
export interface Place {
	readonly document: CanonicalKey["document"]
	readonly node: JsonObject
	readonly pointer: string
}

/**
 * A member of an object as it is read: its value, and the reference tokens of the object that
 * holds it.
 */
export interface Member {
	readonly owner: ReadonlyArray<string>
	readonly value: Json
}

/**
 * A Path Item Object the checks and assembly read: its `paths` key, the use site under `/paths`,
 * the pointer of the object at the end of its reference chain, and its members. A path item with a
 * `$ref` reads as its target's members and the members written beside the `$ref` that its target
 * does not hold, each from the object that holds it; a member both hold is refused PTH-11, and the
 * target's is read.
 */
export interface PathItem {
	readonly key: string
	readonly members: ReadonlyMap<string, Member>
	readonly pointer: string
	readonly tokens: ReadonlyArray<string>
	readonly use: string
}

/**
 * An Operation Object under a path item. `additional` marks a 3.2 `additionalOperations` entry,
 * whose method is its key as written; a fixed method field's method is upper-cased.
 */
export interface ItemOperation {
	readonly additional: boolean
	readonly item: PathItem
	readonly method: string
	readonly node: JsonObject
	readonly pointer: string
	readonly tokens: ReadonlyArray<string>
}

/**
 * A path or server template expression, `{name}`, the name its one capture.
 */
export const expression = regex("\\{([^{}]+)\\}", "gu")

/**
 * Return the expression names of a template in order, repeats kept.
 */
export const expressionsOf = (template: string): readonly string[] =>
	Arr.getSomes(
		Arr.map(Arr.fromIterable(Str.matchAll(expression)(template)), (match) =>
			Option.fromUndefinedOr(match[1])
		)
	)

/**
 * The member `name` of the entry document's root object, `None` when it has none.
 */
export const rootMember = (resolution: Resolution, name: string): Option.Option<Json> =>
	memberOf(resolution.value, name)

/**
 * The entries of a value that is an object, none for anything else.
 */
export const entriesOf = (value: Json): readonly (readonly [string, Json])[] =>
	isObject(value) ? Record.toEntries(value) : []

/**
 * The items of a value that is an array, none for anything else.
 */
export const listOf = (value: Json): readonly Json[] => (isArray(value) ? value : [])

/**
 * The member `name` of a value that is an object, `None` for anything else or an object without it.
 */
const memberOf = (value: Json, name: string): Option.Option<Json> =>
	isObject(value) ? Record.get(value, name) : Option.none()

/**
 * The entries of the member `name` of `value`, none when it holds no object there.
 */
export const entriesAt = (value: Json, name: string): readonly (readonly [string, Json])[] =>
	Option.match(memberOf(value, name), { onNone: () => [], onSome: entriesOf })

/**
 * The items of the member `name` of `value`, none when it holds no array there.
 */
export const listAt = (value: Json, name: string): readonly Json[] =>
	Option.match(memberOf(value, name), { onNone: () => [], onSome: listOf })

/**
 * The entries of `/components/<section>` of the entry document, none where it holds no object there.
 */
export const componentEntries = (
	resolution: Resolution,
	section: string
): readonly (readonly [string, Json])[] =>
	Option.match(rootMember(resolution, "components"), {
		onNone: () => [],
		onSome: (components) => entriesAt(components, section)
	})

/**
 * Construct the canonical key of `pointer` in the entry document.
 */
export const site = (resolution: Resolution, pointer: string): CanonicalKey => ({
	document: resolution.document,
	pointer
})

/**
 * Follow the object at a use site through its Reference Object to the end of the chain, read from
 * the document of the set that holds it. A site with no reference is `node` itself; a target that
 * is not an object is `None`.
 */
export const locate = (
	resolution: Resolution,
	at: CanonicalKey,
	node: Json
): Option.Option<Place> => {
	const target = resolution.references.get(keyOf(at))?.target ?? at
	const value =
		target === at
			? Option.some(node)
			: Option.flatMap(
					Option.fromUndefinedOr(resolution.documents.get(target.document)),
					(document) => nodeAt(document, target.pointer)
				)

	return value.pipe(
		Option.filter(isObject),
		Option.map((object) => ({
			document: target.document,
			node: object,
			pointer: target.pointer
		}))
	)
}

/** A path item's member `name`, read from the object that holds it. */
export const itemMember = (item: PathItem, name: string): Option.Option<Member> =>
	Option.fromUndefinedOr(item.members.get(name))

/** The member `name` of the object `node` held at `owner`. */
export const ownMember = (
	node: JsonObject,
	owner: ReadonlyArray<string>,
	name: string
): Option.Option<Member> => Option.map(Record.get(node, name), (value) => ({ owner, value }))

/** The members of an object held at `owner`, each with that owner. */
const membersAt = (
	node: JsonObject,
	owner: ReadonlyArray<string>
): ReadonlyArray<readonly [string, Member]> =>
	Arr.map(Record.toEntries(node), ([name, value]) => [name, { owner, value }] as const)

/**
 * The path item at `paths` key `key`, whose value at the use site is `value`. A path item whose
 * reference chain ends in another document of the set is none: the checks and assembly read entry
 * sites (PTH-10 refuses it).
 */
const pathItemAt = (resolution: Resolution, key: string, value: Json): Option.Option<PathItem> => {
	const useTokens = ["paths", key]
	const use = formatPointer(useTokens)

	return locate(resolution, site(resolution, use), value).pipe(
		Option.filter((located) => located.document === resolution.document),
		Option.flatMap((located) =>
			parsePointerResult(located.pointer).pipe(
				Result.getSuccess,
				Option.map((tokens): PathItem => {
					const own = membersAt(located.node, tokens)
					const beside =
						located.pointer === use || !isObject(value)
							? []
							: Arr.filter(
									membersAt(value, useTokens),
									([name]) => name !== "$ref" && !Record.has(located.node, name)
								)
					return {
						key,
						members: new Map([...own, ...beside]),
						pointer: located.pointer,
						tokens,
						use
					}
				})
			)
		)
	)
}

/**
 * Return the entry document's path items in `paths` order.
 */
export const pathItems = (resolution: Resolution): readonly PathItem[] =>
	Arr.flatMap(entriesAt(resolution.value, "paths"), ([key, value]) =>
		Option.toArray(pathItemAt(resolution, key, value))
	)

/**
 * The operations of a path item: its fixed method members in the order the line's specification
 * lists them, then, on 3.2, its `additionalOperations` entries. A member that is no object is no
 * operation.
 */
export const operationsOf = (resolution: Resolution, item: PathItem): readonly ItemOperation[] => {
	const member = (name: string): Option.Option<Member> => itemMember(item, name)
	const fixed = Arr.flatMap(methodMembers(resolution.line), (name) =>
		member(name).pipe(
			Option.map((held) => ({
				additional: false,
				method: Str.toUpperCase(name),
				tokens: [...held.owner, name],
				value: held.value
			})),
			Option.toArray
		)
	)
	const extra =
		resolution.line === "3.2"
			? Option.match(member("additionalOperations"), {
					onNone: () => [],
					onSome: (held) =>
						Arr.map(entriesOf(held.value), ([name, value]) => ({
							additional: true,
							method: name,
							tokens: [...held.owner, "additionalOperations", name],
							value
						}))
				})
			: []

	return Arr.flatMap([...fixed, ...extra], ({ additional, method, tokens, value }) =>
		isObject(value)
			? [
					{
						additional,
						item,
						method,
						node: value,
						pointer: formatPointer(tokens),
						tokens
					}
				]
			: []
	)
}

/**
 * A spec-text rule: the section its refusal cites, the element and the message it names, what it advises, and the
 * scope and severity its findings take unless a finding states its own.
 */
export interface CheckRule {
	readonly advice: Advice
	readonly anchor: string
	readonly element: string
	readonly message: string
	readonly scope: "document" | "element" | "operation"
	readonly severity: "notice" | "refusal"
}

/**
 * What one finding of a spec-text check states: its code, its pointer, the pointers it relates (none when the list is
 * empty), and its scope and severity, its rule's as its module's `at` copies them in, or its own.
 */
interface FindingFacts<Code extends string> {
	readonly code: Code
	readonly pointer: string
	readonly related: ReadonlyArray<string>
	readonly scope: CheckRule["scope"]
	readonly severity: CheckRule["severity"]
}

/**
 * One finding of a spec-text check: outside every operation (a component, a path, a document-level object), or within
 * one operation. Its document is the one its check collects it under (toDiagnostic).
 */
export type CheckFinding<Code extends string> =
	| (FindingFacts<Code> & Readonly<{ _tag: "outside" }>)
	| (FindingFacts<Code> & Readonly<{ _tag: "within"; operation: ItemOperation }>)

/** The finding of `code` at `pointer`, outside every operation, relating nothing, scoped and graded as its rule. */
export const findingAt = <Code extends string>(
	rules: Readonly<Record<Code, CheckRule>>,
	code: Code,
	pointer: string
): CheckFinding<Code> => ({
	_tag: "outside",
	code,
	pointer,
	related: [],
	scope: rules[code].scope,
	severity: rules[code].severity
})

/** The finding sat in `operation`. */
export const withinOperation = <Code extends string>(
	finding: CheckFinding<Code>,
	operation: ItemOperation
): CheckFinding<Code> => ({
	_tag: "within",
	code: finding.code,
	operation,
	pointer: finding.pointer,
	related: finding.related,
	scope: finding.scope,
	severity: finding.severity
})

/** The diagnostic's operation of an operation: its method, its path key, and the `operationId` its node names. */
const operationOf = (operation: ItemOperation): DiagnosticOperation => {
	const operationId = stringMember(operation.node, "operationId")

	return operationId === undefined
		? { _tag: "routed", method: operation.method, path: operation.item.key }
		: { _tag: "named", method: operation.method, operationId, path: operation.item.key }
}

/**
 * Whether a finding sits inside the target of its path item's Reference Object: then the use site is
 * its pointer and the target's pointer is related (design 3.3). A member written beside the `$ref`
 * sits at the use site already.
 */
const underReference = (operation: ItemOperation, pointer: string): boolean =>
	operation.item.use !== operation.item.pointer && isPointerWithin(operation.item.pointer, pointer)

/**
 * A finding's scope, pointer and related pointers as its diagnostic names them: inside an operation whose path item
 * is a Reference Object, a finding in the reference's target sits at the use site, its own pointer related first.
 * An operation-scope finding sits within its operation, and a document-scope one outside every operation; either
 * otherwise is a defect of its check.
 */
const placedOf = <Code extends string>(
	finding: CheckFinding<Code>
): Effect.Effect<
	Readonly<{ pointer: string; related: ReadonlyArray<string>; scope: DiagnosticScope }>
> => {
	switch (finding._tag) {
		case "outside":
			switch (finding.scope) {
				case "document":
					return Effect.succeed({
						pointer: finding.pointer,
						related: finding.related,
						scope: documentScope
					})
				case "element":
					return Effect.succeed({
						pointer: finding.pointer,
						related: finding.related,
						scope: elementScope
					})
				case "operation":
					return Effect.die(`${finding.code}: an operation-scope finding outside every operation`)
			}
		case "within": {
			const { operation } = finding
			const at = operationOf(operation)
			const placed = underReference(operation, finding.pointer)
				? { pointer: operation.item.use, related: [finding.pointer, ...finding.related] }
				: { pointer: finding.pointer, related: finding.related }

			switch (finding.scope) {
				case "document":
					return Effect.die(`${finding.code}: a document-scope finding within an operation`)
				case "element":
					return Effect.succeed({ ...placed, scope: { _tag: "operationElement", operation: at } })
				case "operation":
					return Effect.succeed({ ...placed, scope: { _tag: "operation", operation: at } })
			}
		}
	}
}

/**
 * The diagnostic of one finding under its rule. Under a Reference Object the use site is the
 * pointer and the target is related (design 3.3), before the finding's own related pointers; its document is the one
 * its check collects it under.
 */
export const toDiagnostic = <Code extends string>(
	resolution: Resolution,
	document: CanonicalKey["document"],
	rule: CheckRule,
	finding: CheckFinding<Code>
): Effect.Effect<Diagnostic> =>
	Effect.flatMap(placedOf(finding), (placed) =>
		makeDiagnostic({
			advice: rule.advice,
			code: finding.code,
			document,
			element: rule.element,
			message: rule.message,
			openapi: rootMember(resolution, "openapi").pipe(
				Option.filter(Predicate.isString),
				Option.getOrElse(() => patchVersion[resolution.line])
			),
			pointer: placed.pointer,
			related: Arr.map(placed.related, (pointer) => site(resolution, pointer)),
			scope: placed.scope,
			severity: finding.severity,
			specSection: specSectionUrl(resolution.line, rule.anchor)
		})
	)
