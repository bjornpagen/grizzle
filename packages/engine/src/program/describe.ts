import * as Result from "@bjornpagen/grizzle-text/base/result"
import { assumedAdvice } from "#compiler/core/advice.ts"
import { type Json, orThrow } from "#compiler/core/canonical.ts"
import type { CompileError } from "#compiler/core/errors.ts"
import type { InstallationKey } from "#compiler/core/identity.ts"
import { noClock, transactionClock } from "#compiler/ir/clock.ts"
import { firstCodebook } from "#compiler/ir/codes.ts"
import { toQueryDescription } from "#compiler/ir/describe.ts"
import type { LoweredProgram } from "#compiler/ir/products.ts"
import { compileQuery, ownSchema, querySchema } from "#compiler/program/compile.ts"
import { queryInput, type SchemaInput } from "#compiler/program/input.ts"
import { schemaArtifacts } from "#compiler/program/schema.ts"
import { type Owned, own, rostersOf } from "#compiler/schema/own.ts"

/**
 * describeQuery and lowerQuery: the inspection vocabulary over query values, internal to the engine (tests and the compile
 * profiler read it; no package export does).
 *
 * - describeQuery: a query or ordered value to its QueryDescription, its Description in canonical JSON form
 *   (ir/describe.ts). Like every builder-side convenience it is synchronous and throws the
 *   CompileError for a value it cannot describe: a value the builder did not make,
 *   or a child query that still names an attachment's parent variables.
 * - lowerQuery: the optimized artifact's statement texts, the LoweredProgram view of a template compiled for
 *   the `snapshot` context (ir/products.ts): exactly what the runtime would send, every result column cast
 *   to text.
 */
export const describeQuery = (query: unknown): Json => {
	const input = queryInput(query)
	const description = orThrow(Result.flatMap(input, (i) => toQueryDescription(i.desc)))
	return description
}

/** The schema a query's artifacts are computed over, owned: a role's base, or the schema itself. */
const ownedOf = (input: SchemaInput): Result.Result<Owned, CompileError> => {
	switch (input.kind) {
		case "owned":
			return Result.ok(input.owned)
		case "role":
			return Result.map(input.level.owned(), (role) => role.base)
		case "built":
			return input.content.owned()
		case "desc":
			return own(input.desc)
	}
}

/** The entry point compiles for the snapshot context, before any admission, read as rows, in the installation of key
 * `key`, under a fresh installation's codes of the schema's rosters (ir/codes.ts firstCodebook). */
export const lowerQuery = (
	query: unknown,
	key: InstallationKey
): Result.Result<LoweredProgram, CompileError> => {
	const input = queryInput(query)
	if (!input.ok) {
		return input
	}
	const choice = querySchema(input.value, ownSchema)
	if (!choice.ok) {
		return choice
	}
	const owned = ownedOf(choice.value.schema)
	if (!owned.ok) {
		return owned
	}
	const artifacts = schemaArtifacts(choice.value.schema, {
		codes: firstCodebook(rostersOf(owned.value)),
		planAdvice: assumedAdvice,
		key
	})
	if (!artifacts.ok) {
		return artifacts
	}
	const template = compileQuery(choice.value.source, {
		context: "snapshot",
		artifacts: artifacts.value,
		read: "rows",
		clock: noClock,
		source: transactionClock
	})
	if (!template.ok) {
		return template
	}
	return Result.ok(
		Object.freeze({ statements: Object.freeze(template.value.optimized.map((s) => s.sql)) })
	)
}
