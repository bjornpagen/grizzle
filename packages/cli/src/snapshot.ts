/**
 * The committed snapshot's facts a consumer's tests and scripts read, read-only, from `migrations/<root>/<folder>/snapshot.json`
 * as `grizzle migrate new` committed it: the indexes the installation creates beside its tables' keys (indexesOf) and its
 * integrity constraints, each declared constraint and each relation's key (constraintsOf). Nothing here checks a value:
 * PostgreSQL alone checks every domain, pattern and constraint, and a call one refuses answers DomainRefused or Refused.
 */
import { type Read, readCanonical } from "@bjornpagen/grizzle-engine/protocol"
import type { ConstraintRule } from "@bjornpagen/grizzle-schema/desc"
import { Array as Arr, Data, Result } from "effect"

/** A snapshot text that is no snapshot grizzle wrote: why, at the node that is not one. */
export class SnapshotUnreadable extends Data.TaggedError("SnapshotUnreadable")<{
	readonly detail: string
}> {}

/** An index the installation creates on one of its tables, beside the table's own keys: its name and its DDL. */
export interface SnapshotIndex {
	readonly schema: string
	readonly relation: string
	readonly index: string
	readonly statements: Arr.NonEmptyReadonlyArray<string>
}

/**
 * An integrity constraint of the installation: a declared constraint of a layer (its name, disclosure and its rule's kind), or a
 * relation's key (the attributes no two of its rows share).
 */
export type SnapshotConstraint =
	| {
			readonly tag: "Constraint"
			readonly layer: string
			readonly name: string
			readonly disclosure: "hidden" | "disclosed"
			readonly kind: ConstraintRule["kind"]
	  }
	| {
			readonly tag: "Key"
			readonly layer: string
			readonly relation: string
			readonly attributes: Arr.NonEmptyReadonlyArray<string>
	  }

type Node = { readonly [key: string]: unknown }

const isNode = (v: unknown): v is Node => typeof v === "object" && v !== null && !Arr.isArray(v)

const isText = (v: unknown): v is string => typeof v === "string"

const texts = (v: unknown): Result.Result<ReadonlyArray<string>, SnapshotUnreadable> =>
	Arr.isArray(v) && Arr.every(v, isText)
		? Result.succeed(v)
		: Result.fail(new SnapshotUnreadable({ detail: "a list of texts is not one" }))

const nonEmpty = (
	v: unknown,
	what: string
): Result.Result<Arr.NonEmptyReadonlyArray<string>, SnapshotUnreadable> =>
	Result.flatMap(texts(v), (items) =>
		Arr.isReadonlyArrayNonEmpty(items)
			? Result.succeed(items)
			: Result.fail(new SnapshotUnreadable({ detail: `${what} is empty` }))
	)

const nodes = (v: unknown, what: string): Result.Result<ReadonlyArray<Node>, SnapshotUnreadable> =>
	Arr.isArray(v) && Arr.every(v, isNode)
		? Result.succeed(v)
		: Result.fail(new SnapshotUnreadable({ detail: `${what} is not a list of objects` }))

/** The snapshot's top object, read from its canonical JSON text. */
const snapshotOf = (text: string): Result.Result<Node, SnapshotUnreadable> => {
	const read: Read<unknown> = readCanonical(text)
	return read.kind === "malformed"
		? Result.fail(new SnapshotUnreadable({ detail: read.detail }))
		: isNode(read.value) && read.value["format"] === "grizzle.snapshot"
			? Result.succeed(read.value)
			: Result.fail(new SnapshotUnreadable({ detail: "the text is no grizzle snapshot" }))
}

/** A two-part key's parts: `[schema, name]`. */
const pair = (
	key: unknown,
	what: string
): Result.Result<readonly [string, string], SnapshotUnreadable> => {
	const parts = isNode(key) ? key["parts"] : undefined
	return Arr.isArray(parts) && parts.length === 2 && isText(parts[0]) && isText(parts[1])
		? Result.succeed([parts[0], parts[1]] as const)
		: Result.fail(new SnapshotUnreadable({ detail: `${what}'s key is not [schema, name]` }))
}

/** Every index the snapshot's installation creates, in its objects' order. */
export const indexesOf = (
	snapshot: string
): Result.Result<ReadonlyArray<SnapshotIndex>, SnapshotUnreadable> =>
	Result.flatMap(snapshotOf(snapshot), (top) =>
		Result.flatMap(nodes(top["objects"], "objects"), (objects) =>
			Result.all(
				Arr.map(
					Arr.filter(objects, (o) => o["kind"] === "index"),
					(o) => {
						const owner = isNode(o["owner"]) ? o["owner"]["key"] : undefined
						return Result.flatMap(pair(o["key"], "an index"), ([, index]) =>
							Result.flatMap(pair(owner, "an index's table"), ([schema, relation]) =>
								Result.map(
									nonEmpty(o["statements"], "an index's statements"),
									(statements): SnapshotIndex => ({ schema, relation, index, statements })
								)
							)
						)
					}
				)
			)
		)
	)

const constraintKinds: ReadonlyArray<ConstraintRule["kind"]> = [
	"key",
	"inclusion",
	"tuple",
	"denial",
	"firstWriterWinsKey",
	"denseSequence",
	"sequence",
	"hierarchy"
]

const kindOf = (v: unknown): Result.Result<ConstraintRule["kind"], SnapshotUnreadable> => {
	const found = Arr.findFirst(constraintKinds, (k) => k === v)
	return found._tag === "Some"
		? Result.succeed(found.value)
		: Result.fail(
				new SnapshotUnreadable({ detail: `a constraint's rule is of no kind grizzle writes` })
			)
}

/** One layer's constraints: its declared constraints, then each relation's key, each in its description's order. */
const layerConstraints = (
	layer: Node
): Result.Result<ReadonlyArray<SnapshotConstraint>, SnapshotUnreadable> => {
	const name = layer["name"]
	if (!isText(name)) {
		return Result.fail(new SnapshotUnreadable({ detail: "a layer states no name" }))
	}
	const constraints = Result.flatMap(nodes(layer["constraints"], "a layer's constraints"), (cs) =>
		Result.all(
			Arr.map(cs, (c) => {
				const rule = c["rule"]
				const disclosure = c["disclosure"]
				return isText(c["name"]) &&
					isNode(rule) &&
					(disclosure === "hidden" || disclosure === "disclosed")
					? Result.map(kindOf(rule["kind"]), (kind): SnapshotConstraint => ({
							tag: "Constraint",
							layer: name,
							name: String(c["name"]),
							disclosure,
							kind
						}))
					: Result.fail(
							new SnapshotUnreadable({ detail: "a constraint states no name, disclosure or rule" })
						)
			})
		)
	)
	const keys = Result.flatMap(nodes(layer["relations"], "a layer's relations"), (rs) =>
		Result.all(
			Arr.flatMap(rs, (r) => {
				const definition = r["definition"]
				const key = isNode(definition) ? definition["key"] : undefined
				return isText(r["name"]) && key !== undefined
					? [
							Result.map(nonEmpty(key, "a relation's key"), (attributes): SnapshotConstraint => ({
								tag: "Key",
								layer: name,
								relation: String(r["name"]),
								attributes
							}))
						]
					: []
			})
		)
	)
	return Result.flatMap(constraints, (cs) => Result.map(keys, (ks) => [...cs, ...ks]))
}

/** Every integrity constraint of the snapshot's installation, layer by layer in its description's order. */
export const constraintsOf = (
	snapshot: string
): Result.Result<ReadonlyArray<SnapshotConstraint>, SnapshotUnreadable> =>
	Result.flatMap(snapshotOf(snapshot), (top) => {
		const description = top["description"]
		return Result.flatMap(
			nodes(isNode(description) ? description["schemas"] : undefined, "the description's layers"),
			(layers) => Result.map(Result.all(Arr.map(layers, layerConstraints)), Arr.flatten)
		)
	})
