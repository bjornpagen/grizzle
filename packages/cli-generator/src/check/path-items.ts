import type { Json } from "@bjornpagen/grizzle-text/utf8"
import { regex } from "arkregex"
import { Array as Arr, Effect, Option, Predicate, Record, Result, String as Str } from "effect"
import { makeDiagnostic } from "#model/diagnostic.ts"
import type { Diagnostic } from "#model/diagnostic.ts"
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
	readonly id: string | undefined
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
						id: stringMember(value, "operationId"),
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
 * Convert an operation to a diagnostic's operation identity: method, path key and, when declared,
 * operationId.
 */
const operationOf = (operation: ItemOperation) =>
	operation.id === undefined
		? { method: operation.method, path: operation.item.key }
		: { method: operation.method, operationId: operation.id, path: operation.item.key }

/**
 * A spec-text rule: the section its refusal cites, the element and the message it names, and the
 * scope and severity its findings take unless a finding states its own.
 */
export interface CheckRule {
	readonly anchor: string
	readonly element: string
	readonly hint?: string
	readonly message: string
	readonly scope: "document" | "element" | "operation"
	readonly severity: "notice" | "refusal"
}

/**
 * One finding of a spec-text check: its code, the operation it sits in, its pointer, the pointers it
 * relates, and the scope and severity it states over its rule's.
 */
export interface CheckFinding<Code extends string> {
	readonly code: Code
	/** The document of the set the finding sits in, when it is not the entry. */
	readonly document?: CanonicalKey["document"]
	readonly operation?: ItemOperation
	readonly pointer: string
	readonly related?: readonly string[]
	readonly scope?: CheckRule["scope"]
	readonly severity?: CheckRule["severity"]
}

/**
 * Whether a finding sits inside the target of its path item's Reference Object: then the use site is
 * its pointer and the target's pointer is related (design 3.3). A member written beside the `$ref`
 * sits at the use site already.
 */
const underReference = (operation: ItemOperation, pointer: string): boolean =>
	operation.item.use !== operation.item.pointer && isPointerWithin(operation.item.pointer, pointer)

/**
 * The diagnostic of one finding under its rule. Under a Reference Object the use site is the
 * pointer and the target is related (design 3.3), before the finding's own related pointers.
 */
export const toDiagnostic = <Code extends string>(
	resolution: Resolution,
	rule: CheckRule,
	finding: CheckFinding<Code>
): Effect.Effect<Diagnostic> => {
	const { operation } = finding
	const viaReference = operation !== undefined && underReference(operation, finding.pointer)
	const related = [...(viaReference ? [finding.pointer] : []), ...(finding.related ?? [])]

	return makeDiagnostic({
		code: finding.code,
		document: finding.document ?? resolution.document,
		element: rule.element,
		hint: rule.hint,
		message: rule.message,
		openapi: rootMember(resolution, "openapi").pipe(
			Option.filter(Predicate.isString),
			Option.getOrElse(() => patchVersion[resolution.line])
		),
		operation: operation === undefined ? undefined : operationOf(operation),
		pointer: viaReference ? operation.item.use : finding.pointer,
		related: Arr.isReadonlyArrayNonEmpty(related)
			? Arr.map(related, (pointer) => site(resolution, pointer))
			: undefined,
		scope: finding.scope ?? rule.scope,
		severity: finding.severity ?? rule.severity,
		specSection: specSectionUrl(resolution.line, rule.anchor)
	})
}
