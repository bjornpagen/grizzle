import type { Json } from "@bjornpagen/grizzle-text/utf8"
import { Array as Arr, Option, Record as Rec, Result } from "effect"
import type { EventContract, EventData, RetryWhen, StreamEvent } from "#model/entities.ts"
import { isObject } from "#model/json-tree.ts"
import { isJsonPointer } from "#model/pointer.ts"
import { flattenSchema } from "#model/schema-graph.ts"
import { childKey, nodeOption, schemaGraphOf, settle } from "#normalize/document-set.ts"
import { holdsJsonContentSchema, schemaKeyAt } from "#normalize/schemas.ts"
import type { CanonicalKey } from "#resolve/canonical.ts"
import type { Resolution } from "#resolve/index.ts"
import {
	anything,
	array,
	boolean,
	literal,
	member,
	members,
	number,
	optionalMember,
	refine,
	string,
	struct,
	union
} from "#runtime/read.ts"
import type { Members, Reader, ReadIssues } from "#runtime/read.ts"
import { isJsonFamily } from "#runtime/sequential.ts"

/**
 * Why an `itemSchema`'s event contract is refused, each at the place it names: an `x-stream` that is not one of its
 * forms; an `x-stream` on a branch that names no event; a `retryWhen` on an event whose data is not JSON; one event
 * named by two branches that say different things of it.
 */
type EventStreamFinding =
	| Readonly<{ at: CanonicalKey; code: "MED-18/stream-role-invalid" }>
	| Readonly<{ at: CanonicalKey; code: "MED-18/stream-role-unnamed" }>
	| Readonly<{ at: CanonicalKey; code: "MED-18/stream-retry-not-json" }>
	| Readonly<{ at: CanonicalKey; code: "MED-18/stream-event-twice" }>

/**
 * A schema node read by `read` when it is an object: none where it is no object or `read` refuses one of the members it
 * reads. The members it does not read are any.
 */
const objectRead =
	<A>(read: (object: Members) => Result.Result<A, ReadIssues>) =>
	(node: Json): Option.Option<A> =>
		members(node).pipe(Result.flatMap(read), Result.getSuccess)

/** The lists a union schema names its branches in. */
const readUnion = objectRead((object) =>
	struct(
		object,
		{
			anyOf: optionalMember(object, "anyOf", array(anything)),
			oneOf: optionalMember(object, "oneOf", array(anything))
		},
		anything
	)
)

/** The keywords that may fix a schema to one value. */
const readConstant = objectRead((object) =>
	struct(
		object,
		{
			const: optionalMember(object, "const", anything),
			enum: optionalMember(object, "enum", array(anything))
		},
		anything
	)
)

/** A string schema's content media type, when it declares one. */
const readContentMediaType = objectRead((object) =>
	optionalMember(object, "contentMediaType", string)
)

/** A schema's `x-stream`, when it has one. */
const readAnnotation = objectRead((object) => optionalMember(object, "x-stream", anything))

/** An event's name as a schema admits it: a string. */
const readName = (value: unknown): Option.Option<string> => Result.getSuccess(string(value))

/**
 * The forms of `x-stream`: a role; a failure role with the pointer and value that say retrying is safe; or a ready role
 * with the name of the one event that follows it. Any other member refuses the form.
 */
type StreamRole =
	| Readonly<{ _tag: "RetriedError"; retryWhen: RetryWhen }>
	| Readonly<{ _tag: "ReadyThen"; next: string }>
	| Readonly<{ _tag: "End" | "Error" | "Ready" }>

/** Each plain role `x-stream` names, by its tag. */
const plainRoles = { end: "End", error: "Error", ready: "Ready" } as const

/** A failure role's `retryWhen`: the JSON Pointer into its data and the scalar there that says retrying is safe. */
const retryWhen: Reader<RetryWhen> = (value) =>
	Result.flatMap(members(value), (object) =>
		struct(
			object,
			{
				equals: member(object, "equals", union([string, number, boolean])),
				pointer: member(object, "pointer", refine(string, isJsonPointer, "a JSON Pointer"))
			},
			false
		)
	)

/** An `x-stream` read as one of its forms, each closed. */
const streamRole: Reader<StreamRole> = union([
	(value) =>
		Result.flatMap(members(value), (object) =>
			struct(
				object,
				{
					retryWhen: member(object, "retryWhen", retryWhen),
					role: member(object, "role", literal("error"))
				},
				false
			)
		).pipe(
			Result.map(({ retryWhen: when }): StreamRole => ({ _tag: "RetriedError", retryWhen: when }))
		),
	(value) =>
		Result.flatMap(members(value), (object) =>
			struct(
				object,
				{ next: member(object, "next", string), role: member(object, "role", literal("ready")) },
				false
			)
		).pipe(Result.map(({ next }): StreamRole => ({ _tag: "ReadyThen", next }))),
	(value) =>
		Result.flatMap(members(value), (object) =>
			struct(
				object,
				{
					role: member(object, "role", union([literal("end"), literal("error"), literal("ready")]))
				},
				false
			)
		).pipe(Result.map(({ role }): StreamRole => ({ _tag: plainRoles[role] })))
])

/** Whether two events' data read alike: both text, both JSON no schema checks, or both JSON one schema checks. */
const sameData = (left: EventData, right: EventData): boolean =>
	typeof left === "string" || typeof right === "string" ? left === right : left.json === right.json

/**
 * Whether two rows say the same of their event: its data, its role and its retry rule. A union's derived equivalence
 * cannot be used: a row without a retry rule also matches the member that has one, so the two would compare equal.
 */
const sameRow = (left: StreamEvent, right: StreamEvent): boolean => {
	if (left._tag !== right._tag || !sameData(left.data, right.data)) {
		return false
	}

	switch (left._tag) {
		case "RetriedError":
			return (
				right._tag === "RetriedError" &&
				left.retryWhen.equals === right.retryWhen.equals &&
				left.retryWhen.pointer === right.retryWhen.pointer
			)
		case "ReadyThen":
			return right._tag === "ReadyThen" && left.next === right.next
		case "Item":
		case "End":
		case "Error":
		case "Ready":
			return true
	}
}

/**
 * The branches of an `itemSchema`: the members of its `oneOf`, else of its `anyOf`, each after its references; a
 * schema with neither is its own one branch.
 */
const branchesOf = (resolution: Resolution, root: CanonicalKey): ReadonlyArray<CanonicalKey> => {
	const listed = nodeOption(resolution, root).pipe(
		Option.flatMap(readUnion),
		Option.flatMap((found) =>
			found.oneOf.pipe(
				Option.filter(Arr.isReadonlyArrayNonEmpty),
				Option.map((branches) => ["oneOf", branches.length] as const),
				Option.orElse(() =>
					found.anyOf.pipe(
						Option.filter(Arr.isReadonlyArrayNonEmpty),
						Option.map((branches) => ["anyOf", branches.length] as const)
					)
				)
			)
		)
	)

	return Option.match(listed, {
		onNone: () => [root],
		onSome: ([keyword, count]) =>
			Array.from({ length: count }, (_, index) =>
				settle(resolution, childKey(root, keyword, String(index)))
			)
	})
}

/**
 * The schema of a branch's property `name`: the first schema the branch is the conjunction of that declares it, read
 * through `$ref` and `allOf` by the walk bodies and parameters read theirs by (model/schema-graph.ts flattenSchema),
 * after its references.
 */
const propertyOf = (
	resolution: Resolution,
	branch: CanonicalKey,
	name: string
): Option.Option<CanonicalKey> =>
	Arr.findFirst(
		flattenSchema(schemaGraphOf(resolution), branch).nodes,
		({ keywords }) => keywords.properties !== undefined && Rec.has(keywords.properties, name)
	).pipe(Option.map(({ at }) => settle(resolution, childKey(at, "properties", name))))

/**
 * The one string a schema admits, by `const` or a one-member `enum`.
 */
const constantOf = (node: Json): Option.Option<string> =>
	readConstant(node).pipe(
		Option.flatMap((constant) =>
			Option.match(constant.const, {
				onNone: () =>
					constant.enum.pipe(
						Option.filter((values) => values.length === 1),
						Option.flatMap((values) => Option.flatMap(Arr.head(values), readName))
					),
				onSome: readName
			})
		)
	)

/**
 * How a branch's event data reads: `text` unless its `data` property's `contentMediaType` is JSON; then checked
 * against its `contentSchema` where the data holds one (schemas.ts holdsJsonContentSchema), named by the store key of
 * its site (schemas.ts schemaKeyAt, which normalize stores as a root of its own), else JSON no schema checks.
 */
const dataOf = (resolution: Resolution, branch: CanonicalKey): EventData =>
	propertyOf(resolution, branch, "data").pipe(
		Option.flatMap((at) =>
			nodeOption(resolution, at).pipe(
				Option.filter((node) =>
					readContentMediaType(node).pipe(Option.flatten, Option.exists(isJsonFamily))
				),
				Option.map((node) => ({ at, schema: isObject(node) && holdsJsonContentSchema(node) }))
			)
		),
		Option.match({
			onNone: (): EventData => "text",
			onSome: ({ at, schema }): EventData =>
				schema ? { json: schemaKeyAt(resolution, childKey(at, "contentSchema")) } : "json"
		})
	)

/** The roles of `x-stream` a branch's data may be text under: every form but a failure with its retry rule. */
type PlainRole = Exclude<StreamRole, { readonly _tag: "RetriedError" }>

/**
 * What one branch says: an event it names, by its row of the contract (its data and its `x-stream` role: none or a
 * plain role over any data, or a failure with its retry rule over JSON data, so a retry rule on text data is no reading
 * at all); or no event, only how its data prints, which takes no role.
 */
type BranchReading =
	| Readonly<{ _tag: "Named"; at: CanonicalKey; row: StreamEvent }>
	| Readonly<{ _tag: "Unnamed"; at: CanonicalKey; data: EventData }>

/** The contract's row of a branch that names the event `name`, its data `data` and its plain role `role`. */
const plainRow = (name: string, data: EventData, role: PlainRole): StreamEvent =>
	role._tag === "ReadyThen"
		? { _tag: "ReadyThen", data, name, next: role.next }
		: { _tag: role._tag, data, name }

const readBranch = (
	resolution: Resolution,
	branch: CanonicalKey
): Result.Result<BranchReading, EventStreamFinding> => {
	const annotation = nodeOption(resolution, branch).pipe(
		Option.flatMap(readAnnotation),
		Option.flatten
	)
	const at = childKey(branch, "x-stream")
	const decoded = Option.map(annotation, (value) => Result.getSuccess(streamRole(value)))
	const name = propertyOf(resolution, branch, "event").pipe(
		Option.flatMap((event) => nodeOption(resolution, event)),
		Option.flatMap(constantOf)
	)
	const data = dataOf(resolution, branch)
	if (Option.exists(decoded, Option.isNone)) {
		return Result.fail({ at, code: "MED-18/stream-role-invalid" })
	}

	const read = Option.flatten(decoded)

	return Option.match(name, {
		onNone: (): Result.Result<BranchReading, EventStreamFinding> =>
			Option.isSome(read)
				? Result.fail({ at, code: "MED-18/stream-role-unnamed" })
				: Result.succeed({ _tag: "Unnamed", at: branch, data }),
		onSome: (named) =>
			Option.match(read, {
				onNone: (): Result.Result<BranchReading, EventStreamFinding> =>
					Result.succeed({ _tag: "Named", at: branch, row: { _tag: "Item", data, name: named } }),
				onSome: (role) => {
					if (role._tag !== "RetriedError") {
						return Result.succeed({ _tag: "Named", at: branch, row: plainRow(named, data, role) })
					}

					return data === "text"
						? Result.fail({ at, code: "MED-18/stream-retry-not-json" })
						: Result.succeed({
								_tag: "Named",
								at: branch,
								row: { _tag: "RetriedError", data, name: named, retryWhen: role.retryWhen }
							})
				}
			})
	})
}

/**
 * Read the event contract of a `text/event-stream` media type's `itemSchema` at `site` (design of the event lifecycle):
 * each branch of its union, or the schema itself when it is no union, names an event when its `event` property admits
 * one string; its data is JSON when its `data` property's `contentMediaType` is; and its `x-stream` gives its role.
 * A union whose every branch names its event is `Closed`: an event of any other type breaks the contract. Otherwise
 * the branches that name no event say how the data of an event of any other type prints, JSON only when every such
 * branch says JSON. `None` when the contract names no event and prints other data as text, which is the open contract
 * every stream has without one. A ready role's `next` names an event of the contract. A malformed `x-stream`, one on an unnamed branch, a `retryWhen` on text data, or one event
 * named twice with different rows is a finding, so the stream's lifecycle is never guessed.
 */
export const readEventContract = (
	resolution: Resolution,
	site: CanonicalKey
): Result.Result<Option.Option<EventContract>, EventStreamFinding> => {
	const read = Result.all(
		Arr.map(branchesOf(resolution, settle(resolution, site)), (branch) =>
			readBranch(resolution, branch)
		)
	)
	if (Result.isFailure(read)) {
		return Result.fail(read.failure)
	}

	const named = Arr.flatMap(read.success, (branch) =>
		branch._tag === "Named" ? [[branch, branch.row] as const] : []
	)
	const unnamed = Arr.flatMap(read.success, (branch) => (branch._tag === "Unnamed" ? [branch] : []))
	const twice = Arr.findFirst(named, ([, row], index) =>
		Arr.some(
			Arr.take(named, index),
			([, earlier]) => earlier.name === row.name && !sameRow(earlier, row)
		)
	)
	if (Option.isSome(twice)) {
		return Result.fail({ at: twice.value[0].at, code: "MED-18/stream-event-twice" })
	}

	const rows: ReadonlyArray<StreamEvent> = Arr.map(named, ([, row]) => row)
	const events = Arr.dedupeWith(rows, (left, right) => left.name === right.name)
	const strays = Arr.findFirst(
		named,
		([, row]) => row._tag === "ReadyThen" && !Arr.some(events, (event) => event.name === row.next)
	)
	if (Option.isSome(strays)) {
		return Result.fail({
			at: childKey(strays.value[0].at, "x-stream"),
			code: "MED-18/stream-role-invalid"
		})
	}

	if (Arr.isReadonlyArrayNonEmpty(events) && !Arr.isReadonlyArrayNonEmpty(unnamed)) {
		return Result.succeed(Option.some({ events, otherwise: { _tag: "Closed" } }))
	}

	const data =
		Arr.isReadonlyArrayNonEmpty(unnamed) && Arr.every(unnamed, (branch) => branch.data !== "text")
			? "json"
			: "text"

	return Result.succeed(
		events.length === 0 && data === "text"
			? Option.none()
			: Option.some({ events, otherwise: { _tag: "Open", data } })
	)
}
