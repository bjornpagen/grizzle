import type { ConstraintRule, Schema, SemanticDesc } from "@bjornpagen/grizzle-schema/desc"
import { descShape } from "@bjornpagen/grizzle-schema/shape"
import { canonical } from "@bjornpagen/grizzle-schema/wire"
/**
 * The committed snapshot's facts a consumer's tests and scripts read, read-only, from `migrations/<root>/<folder>/snapshot.json`
 * as `grizzle migrate new` committed it: the indexes the installation creates beside its tables' keys (indexesOf) and its
 * integrity constraints, each declared constraint and each relation's key (constraintsOf). Nothing here checks a value:
 * PostgreSQL alone checks every domain, pattern and constraint, and a call one refuses answers DomainRefused or Refused.
 */
import { type Read, readCanonical, readCanonicalFields } from "@bjornpagen/grizzle-text/protocol"
import { Array as Arr, Data, Record as Rec, Result } from "effect"
import {
	decodeSnapshotBytesAuto,
	encodeSnapshotBytes,
	snapshotCompressedName,
	snapshotPlainName
} from "#cli/snapshot-file.ts"

export { encodeSnapshotBytes, snapshotCompressedName, snapshotPlainName }

/** A snapshot text that is no snapshot grizzle wrote: why, at the node that is not one. */
export class SnapshotUnreadable extends Data.TaggedError("SnapshotUnreadable")<{
	readonly detail: string
}> {}

/**
 * Decodes raw bytes read from either `snapshot.json.gz` (compressed) or legacy plain `snapshot.json` into canonical
 * UTF-8 snapshot JSON text.
 */
export const decodeSnapshotText = (bytes: Uint8Array): Result.Result<string, SnapshotUnreadable> =>
	Result.mapError(decodeSnapshotBytesAuto(bytes), (detail) => new SnapshotUnreadable({ detail }))

/** An index the installation creates on one of its tables, beside the table's own keys: its name and its DDL. */
export interface SnapshotIndex {
	readonly schema: string
	readonly relation: string
	readonly index: string
	readonly statements: Arr.NonEmptyReadonlyArray<string>
}

/**
 * An integrity constraint of the installation: a declared constraint of a layer (its name, disclosure and its rule's kind), or a
 * relation's key. An inferred key is proved from the body and names no attributes in the description.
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
	| {
			readonly tag: "InferredKey"
			readonly layer: string
			readonly relation: string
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

type Snapshot = Node & { readonly root: string; readonly description: SemanticDesc }

/**
 * Carry-forward `statement_timeout` (milliseconds) supplied only when reading committed pre-v6 snapshots on disk whose
 * `psqlLogins` lacked an explicit `statementTimeoutMillis` member (matching
 * `Grizzle.Ddl.Snapshot.legacyPsqlStatementTimeoutMillis`). Live `g.psqlLogin` declarations require an explicit
 * `statementTimeoutMillis`.
 *
 * @limitKind provisional
 * @owner packages/cli/src/snapshot.ts (v5 snapshot psqlLogin carry-forward)
 * @unit milliseconds
 * @scope one pre-v6 snapshot's psqlLogin entry read by `grizzle migrate` / `grizzle check`
 * @guards backward compatibility for committed version 5 snapshots predating explicit `statementTimeoutMillis`
 * @measure remove only when no committed installation holds a pre-v6 snapshot lacking `statementTimeoutMillis`
 * @origin SWAT MCP-READER v5 snapshot carry-forward (2026-12-17)
 * @recorded 2026-12-17
 */
const legacyPsqlStatementTimeoutMillis = 30_000

const normalizeLegacyPsqlLogin = (entry: unknown): unknown => {
	if (!isNode(entry)) {
		return entry
	}
	const keys = Rec.keys(entry)
	if (
		keys.length === 3 &&
		keys[0] === "connections" &&
		keys[1] === "name" &&
		keys[2] === "principals"
	) {
		return {
			connections: entry["connections"],
			name: entry["name"],
			principals: entry["principals"],
			statementTimeoutMillis: legacyPsqlStatementTimeoutMillis
		}
	}
	return entry
}

const normalizeLegacyExpected = (entry: unknown): unknown => {
	if (!isNode(entry)) {
		return entry
	}
	const keys = Rec.keys(entry)
	if (keys.length === 2 && keys[0] === "arm" && keys[1] === "constraint") {
		return {
			arm: entry["arm"],
			constraint: entry["constraint"],
			status: "200"
		}
	}
	return entry
}

const normalizeLegacyUpdateProgram = (entry: unknown): unknown =>
	isNode(entry) && Arr.isArray(entry["expected"])
		? { ...entry, expected: Arr.map(entry["expected"], normalizeLegacyExpected) }
		: entry

const defaultLegacyCache = (method: unknown): { readonly kind: "noCache" | "noStore" } =>
	method === "GET" ? { kind: "noCache" } : { kind: "noStore" }

const normalizeLegacyRoute = (entry: unknown): unknown => {
	if (!isNode(entry)) {
		return entry
	}
	const keys = Rec.keys(entry)
	if (keys.length === 3 && keys[0] === "method" && keys[1] === "path" && keys[2] === "program") {
		return {
			cache: defaultLegacyCache(entry["method"]),
			ifMatch: { kind: "none" },
			method: entry["method"],
			path: entry["path"],
			program: entry["program"],
			query: [],
			status: "200"
		}
	}
	if (
		keys.length === 5 &&
		keys[0] === "method" &&
		keys[1] === "path" &&
		keys[2] === "program" &&
		keys[3] === "query" &&
		keys[4] === "status"
	) {
		return {
			cache: defaultLegacyCache(entry["method"]),
			ifMatch: { kind: "none" },
			method: entry["method"],
			path: entry["path"],
			program: entry["program"],
			query: entry["query"],
			status: entry["status"]
		}
	}
	return entry
}

const normalizeLegacyEndpoint = (entry: unknown): unknown =>
	isNode(entry) && Arr.isArray(entry["routes"])
		? { ...entry, routes: Arr.map(entry["routes"], normalizeLegacyRoute) }
		: entry

const normalizeLegacySchema = (schema: unknown): unknown => {
	if (!isNode(schema)) {
		return schema
	}
	const psqlLogins = schema["psqlLogins"]
	const updatePrograms = schema["updatePrograms"]
	const endpoints = schema["endpoints"]
	const nextPsql = Arr.isArray(psqlLogins)
		? { psqlLogins: Arr.map(psqlLogins, normalizeLegacyPsqlLogin) }
		: {}
	const nextPrograms = Arr.isArray(updatePrograms)
		? { updatePrograms: Arr.map(updatePrograms, normalizeLegacyUpdateProgram) }
		: {}
	const nextEndpoints = Arr.isArray(endpoints)
		? { endpoints: Arr.map(endpoints, normalizeLegacyEndpoint) }
		: {}
	return { ...schema, ...nextPsql, ...nextPrograms, ...nextEndpoints }
}

const normalizeLegacyDesc = (description: unknown): unknown => {
	if (!isNode(description) || !Arr.isArray(description["schemas"])) {
		return description
	}
	return {
		...description,
		schemas: Arr.map(description["schemas"], normalizeLegacySchema)
	}
}

const validateSnapshotTop = (
	top: Record<string, unknown>
): Read<Snapshot> | { readonly kind: "misplaced"; readonly detail: string } => {
	if (top["format"] !== "grizzle.snapshot" || top["version"] !== 5) {
		return {
			kind: "misplaced",
			detail:
				"expected a version 5 grizzle snapshot (an older one: purge and regenerate at the pin that wrote it)"
		}
	}
	const description = normalizeLegacyDesc(top["description"])
	const written = canonical(descShape, description, "$.description")
	if (written.kind === "refused") {
		const { path, message } = written.refusal
		return { kind: "misplaced", detail: `${path} ${message}` }
	}
	const isCanonicalDesc = (value: unknown): value is SemanticDesc =>
		value === description && written.ordered
	if (!isCanonicalDesc(description)) {
		return { kind: "misplaced", detail: "$.description has a set out of canonical order" }
	}
	if (description.root !== top["root"]) {
		return { kind: "misplaced", detail: "expected the snapshot's own schema description" }
	}
	return { kind: "read", value: { ...top, root: description.root, description } }
}

/** The description's sets must already be in the schema writer's order, under the declared installation. */
export const readSnapshot = (
	text: string
): Read<Snapshot> | { readonly kind: "misplaced"; readonly detail: string } => {
	const read = readCanonical(text)
	if (read.kind === "malformed") {
		return read
	}
	const top = read.value
	if (!isNode(top)) {
		return {
			kind: "misplaced",
			detail:
				"expected a version 5 grizzle snapshot (an older one: purge and regenerate at the pin that wrote it)"
		}
	}
	return validateSnapshotTop(top)
}

/**
 * Validates canonical JSON across every byte and decodes only snapshot metadata (`format`, `version`, `root`,
 * `generation`, `description`), skipping AST allocation of the large `objects` array for non-head history folders.
 */
export const readSnapshotMetadata = (
	text: string
): Read<Snapshot> | { readonly kind: "misplaced"; readonly detail: string } => {
	const read = readCanonicalFields(text, ["description", "format", "generation", "root", "version"])
	if (read.kind === "malformed") {
		return read
	}
	const fields = read.value
	const top: Record<string, unknown> = {}
	for (const [k, v] of fields) {
		top[k] = v
	}
	return validateSnapshotTop(top)
}

const snapshotOf = (text: string): Result.Result<Snapshot, SnapshotUnreadable> => {
	const read = readSnapshot(text)
	return read.kind === "read"
		? Result.succeed(read.value)
		: Result.fail(new SnapshotUnreadable({ detail: read.detail }))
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

/** Declared constraints and relation keys, in their layer's description order. */
const layerConstraints = (layer: Schema): ReadonlyArray<SnapshotConstraint> => [
	...Arr.map(layer.constraints, (c): SnapshotConstraint => ({
		tag: "Constraint",
		layer: layer.name,
		name: c.name,
		disclosure: c.disclosure,
		kind: c.rule.kind
	})),
	...Arr.map(layer.relations, ({ name, definition }): SnapshotConstraint => {
		const at = { layer: layer.name, relation: name }
		if (definition.kind !== "derived") {
			return { tag: "Key", ...at, attributes: definition.key }
		}
		return definition.key.kind === "inferred"
			? { tag: "InferredKey", ...at }
			: { tag: "Key", ...at, attributes: definition.key.attributes }
	})
]

/** Every integrity constraint of the snapshot's installation, layer by layer in its description's order. */
export const constraintsOf = (
	snapshot: string
): Result.Result<ReadonlyArray<SnapshotConstraint>, SnapshotUnreadable> =>
	Result.map(snapshotOf(snapshot), (top) => Arr.flatMap(top.description.schemas, layerConstraints))
