import * as Result from "@bjornpagen/grizzle-text/base/result"
import {
	type CheckedSchema,
	checkedReality,
	type RealityReading,
	type RealityWorld
} from "#compiler/analysis/schema.ts"
import {
	type AdmittedQuery,
	checkMember,
	type CheckOptions,
	checkQuery,
	checkReadBack
} from "#compiler/check/index.ts"
import { CheckSession } from "#compiler/check/session.ts"
import type { CompileError } from "#compiler/core/errors.ts"
import { noClock } from "#compiler/ir/clock.ts"
import { decodeDesc, factsOp, type SchemaDesc } from "#compiler/ir/desc.ts"
import type { LogicalQuery } from "#compiler/ir/products.ts"
import { parseSchemaInput, type SchemaInput } from "#compiler/program/input.ts"
import { type Owned, own, ownRole } from "#compiler/schema/own.ts"
import { type FixtureSchema, fixtureReach } from "#test/support/compile.ts"
import {
	decodedMember,
	decodedReadBack,
	type MemberDesc,
	type QueryDesc,
	type ReadBackDesc
} from "#test/support/fixtures/ir/desc.ts"

/**
 * A schema owned, or read by the checker: what a compilation's entry point does first, the schema parsed at the public
 * boundary (program/schema.ts parseSchemaInput), so a test hands the compiler what production hands it. A role is
 * owned as its base, reality, and checked as itself. A schema that does not parse or own is a defect of the test here;
 * a test of ownership's refusals calls own itself.
 *
 * The owned reality of a schema value, a role's base, or a SchemaDesc, as the compiler's boundary parses it.
 */
export const ownedInput = (schema: FixtureSchema): Result.Result<Owned, CompileError> =>
	Result.flatMap(parseSchemaInput(schema), ownInput)

/** The owned reality of a parsed schema input: a role's base, or the schema itself (ownedInput). */
export const ownInput = (input: SchemaInput): Result.Result<Owned, CompileError> =>
	own(input.kind === "role" ? input.desc.base : input.desc)

/** The value of a step the test states must succeed; its refusal, thrown, is a defect of the test. */
const orThrow = <A>(result: Result.Result<A, CompileError>): A => {
	if (!result.ok) {
		throw result.error
	}
	return result.value
}

export const owning = (schema: FixtureSchema): Owned => orThrow(ownedInput(schema))

/** The SchemaDesc of a schema value, a role's base, an owned schema or a SchemaDesc, as the compiler's boundary parses it. */
export const schemaDescIn = (schema: FixtureSchema): Result.Result<SchemaDesc, CompileError> =>
	Result.map(parseSchemaInput(schema), (input) =>
		input.kind === "role" ? input.desc.base : input.desc
	)

/** The checked schema an input's queries are checked against: a role's, over its base, or reality's. */
/** What a fixture that states no login reads `owned` by: every derived relation served (compile.ts fixtureReach), so
 * each that can be stored is. */
const fixtureReading = (owned: Owned): RealityReading => ({
	kind: "analyzed",
	reach: fixtureReach(owned)
})

const checkedInput = (input: SchemaInput): Result.Result<CheckedSchema, CompileError> =>
	input.kind === "role"
		? Result.flatMap(ownRole(input.desc), (role) =>
				Result.flatMap(checkedReality(role.base, fixtureReading(role.base)), (base) =>
					base.roleOver(role)
				)
			)
		: Result.flatMap(own(input.desc), (owned) => checkedReality(owned, fixtureReading(owned)))

/** The checked schema of a schema value, or the compiler's refusal of it: its derived relations' analysis among them. */
export const checkedIn = (schema: FixtureSchema): Result.Result<CheckedSchema, CompileError> =>
	Result.flatMap(parseSchemaInput(schema), checkedInput)

export const checking = (schema: FixtureSchema): CheckedSchema => orThrow(checkedIn(schema))

/** The checked schema of a schema value's base, reality's: a role's base's, or the schema's own, which a role reads
 * over (analysis/schema.ts CheckedSchema roleOver). */
export const baseChecking = (schema: FixtureSchema): CheckedSchema<RealityWorld> =>
	orThrow(
		Result.flatMap(schemaDescIn(schema), (desc) =>
			Result.flatMap(own(desc), (owned) => checkedReality(owned, fixtureReading(owned)))
		)
	)

/**
 * An authored query description checked as a compilation checks a caller's Description: decoded at the boundary,
 * where its unlocated nodes are located at their paths (ir/desc.ts decodeDesc), then checked (check/index.ts
 * checkQuery); a description the decode refuses is that refusal.
 */
export const checkAuthored = (
	checked: CheckedSchema,
	desc: QueryDesc,
	options: CheckOptions
): Result.Result<AdmittedQuery, CompileError> =>
	Result.flatMap(decodeDesc("query", desc), (decoded) => checkQuery(checked, decoded, options))

/** The check options an entry point states for a query read as rows: the query's label. */
export const checkOptions = (label: string): CheckOptions => ({
	read: "rows",
	clock: noClock,
	label,
	session: CheckSession.own()
})

/**
 * A member described by a query and a read-back, checked as the write frontend checks them, each labelled by what it
 * is. The member is authored to be decoded, and is decoded inside its ChangeSet, as the write frontend receives it; its
 * relation is an ordinary relation of the schema, resolved by its name as the front end resolves it.
 */
export const checkMemberOf = (
	checked: CheckedSchema,
	member: MemberDesc,
	extra: Partial<CheckOptions>
): Result.Result<LogicalQuery, CompileError> => {
	const decoded = decodedMember(member)
	if (decoded.member.kind !== "query") {
		throw new Error("a member described by a query")
	}
	const source = decoded.member
	const relation = checked.relations.get(decoded.relation)
	if (relation === undefined) {
		throw new Error(`a member of an ordinary relation of the schema, not ${decoded.relation}`)
	}
	return checkMember(
		checked,
		{ op: factsOp(decoded.op), relation, query: source.query, filled: new Set(), loc: decoded.loc },
		{ ...checkOptions(`${member.op} ${member.relation}`), ...extra }
	)
}

export const checkReadBackOf = (
	checked: CheckedSchema,
	readBack: ReadBackDesc,
	extra: Partial<CheckOptions>
): Result.Result<LogicalQuery, CompileError> =>
	checkReadBack(checked, decodedReadBack(readBack), {
		...checkOptions(`read ${readBack.name}`),
		...extra
	})
