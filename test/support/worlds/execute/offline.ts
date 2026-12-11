import * as Engine from "@bjornpagen/grizzle-text/base/result"
import { assert, defined } from "@bjornpagen/testing/assert"
import { Effect } from "effect"
import { collectInputs } from "#adapter/apply/collect.ts"
import { bindFrame } from "#adapter/wire/batch.ts"
import type { InstalledWrite } from "#compiler/core/certificate.ts"
import type { CompileError, EncodingFailure } from "#compiler/core/errors.ts"
import { noClock, transactionClock } from "#compiler/ir/clock.ts"
import type { SchemaArtifacts } from "#compiler/program/schema.ts"
import { writeOptionsOf } from "#compiler/program/write-world.ts"
import { type BindResult, bindWrite } from "#compiler/runtime/write/bind.ts"
import { memberFactsOf } from "#compiler/runtime/write/members.ts"
import { inForce } from "#compiler/runtime/write/transport.ts"
import type { UnservedMember } from "#compiler/served/unserved.ts"
import { noAdvice } from "#compiler/sql/advice.ts"
import { type ParsedChangeSet, parseChangeSet } from "#compiler/write/changeset/value.ts"
import type { EntryClaims } from "#compiler/write/frontend/entry.ts"
import { type CompiledWrite, compileWrite, type LockPlan } from "#compiler/write/program/compile.ts"
import { servedMembers } from "#compiler/write/program/served-members.ts"
import { flightOf, servableWrite } from "#compiler/write/program/served.ts"
import { succeeded } from "#test/support/assert.ts"
import { unitBracket } from "#test/support/bracket.ts"
import { locksOver, testArtifacts, testCompile, writeLocks } from "#test/support/compile.ts"
import type { BuiltRole } from "#test/support/worlds/execute/build.ts"

/** A ChangeSet value as db.apply parses it where it enters: one the builders made always parses. */
export const parsedChange = (changes: unknown): ParsedChangeSet =>
	defined(parseChangeSet(changes), "a ChangeSet value the builders made parses as one")

/**
 * The program of a ChangeSet compiled for a Db of a role under the contexts its claims hold a fact of, with no
 * PostgreSQL, as adapter/served/forms.ts writeEntry compiles it: against the role's artifacts (the declared schema's
 * own names), in the role's world. Its refusal is the CompileError db.apply raises before any SQL.
 */
export const offlineCompile = (
	role: BuiltRole,
	change: ParsedChangeSet,
	claims: ReadonlySet<string>
): Engine.Result<CompiledWrite, CompileError> =>
	compiledUnder(role, change, { kind: "facts", present: claims }, writeLocks)

/**
 * offlineCompile's compile under `claims`, every context's, as a workload's plan compiles it, or a Db's, its flight
 * proved and borrowed under the lock plan `locks` gives over the role's artifacts.
 */
const compiledUnder = (
	role: BuiltRole,
	change: ParsedChangeSet,
	claims: EntryClaims,
	locks: (artifacts: SchemaArtifacts) => LockPlan
): Engine.Result<CompiledWrite, CompileError> => {
	const artifacts = succeeded(testArtifacts(role, testCompile), "the role's artifacts")
	const world = artifacts.world
	if (world.kind !== "role") {
		return assert.fail("a role's artifacts hold its world")
	}
	return compileWrite(world.checked, change.desc, {
		...writeOptionsOf(artifacts, claims, noClock, transactionClock),
		locks: locks(artifacts)
	})
}

/**
 * The program of a ChangeSet as a served member of the role's workload compiles it, with no PostgreSQL: compiled first
 * as the workload's plan compiles it, under every context's claims (program/workload/planned.ts PlannedFrontends), whose
 * refusal refuses the member for every caller; then under the Db's claims; then its array members as a call supplies
 * them (write/program/served-members.ts servedMembers), as generate serves a ChangeSet (adapter/served/project.ts): two
 * array members of one op and relation are its UnservedMember, which the served compile refuses. Each compile proves
 * its flight over `writes`, what the installation's roles may write as its drafted snapshot records it
 * (physical/install/compile.ts InstalledBorrows `writes`), the writes a served compile proves its members over
 * (adapter/served/compile.ts), so a read of a relation no role writes is sealed whatever lock the call holds and takes
 * no borrow (analysis/isolation/seals.ts ReadSeal `unwritten`), as it is served.
 */
export const offlineServed = (
	role: BuiltRole,
	change: ParsedChangeSet,
	claims: ReadonlySet<string>,
	writes: ReadonlyArray<InstalledWrite>
): Engine.Result<CompiledWrite, CompileError | UnservedMember> => {
	const locks = (artifacts: SchemaArtifacts): LockPlan => locksOver(artifacts, writes)
	return Engine.flatMap(compiledUnder(role, change, { kind: "every" }, locks), () =>
		Engine.flatMap(
			compiledUnder(role, change, { kind: "facts", present: claims }, locks),
			(compiled) =>
				Engine.map(servedMembers(compiled.binding.members, change.opaque), () => compiled)
		)
	)
}

/**
 * A bind's result, its failure the host's refusal of the facts: an encoder's, or a CompileError. No input a case draws
 * is past the message bound, so a bound there is the case's own error.
 */
export const withinMessage = (
	bound: ReturnType<typeof bindWrite>
): Engine.Result<BindResult, EncodingFailure | CompileError> => {
	if (bound.ok) {
		return bound
	}
	const failure = bound.error
	if (
		failure._tag === "LiteralBound" ||
		failure._tag === "MessageBound" ||
		failure._tag === "FactsBound"
	) {
		throw new Error(`a drawn ChangeSet's input refused as too large: ${failure._tag}`)
	}
	return Engine.err(failure)
}

/**
 * A compiled write's inputs bound as a served change member binds a call's before any SQL (adapter/served/load.ts
 * changeCall, then adapter/apply/run.ts hostInputs): `facts`, the call's as a JavaScript caller passes them, read against the program's array members
 * (write/program/served-members.ts servedMembers, runtime/write/members.ts memberFactsOf), then normalized and encoded
 * for its slots (`withinMessage`). A ChangeSet no served member holds is its UnservedMember.
 */
export const offlineServedBind = (
	program: CompiledWrite,
	change: ParsedChangeSet,
	facts: unknown
): Engine.Result<BindResult, EncodingFailure | CompileError | UnservedMember> =>
	Engine.flatMap(servedMembers(program.binding.members, change.opaque), (members) =>
		Engine.flatMap(memberFactsOf(facts, members), (read) =>
			withinMessage(
				bindWrite(flightOf(servableWrite(program, unitBracket), program.frontend.codes, noAdvice), {
					members: read,
					params: {},
					transport: inForce(bindFrame)
				})
			)
		)
	)

/**
 * A compiled write's inputs bound as db.apply binds them before any SQL: the ChangeSet's facts collected, normalized
 * and encoded for the program's slots (`withinMessage`).
 */
export const offlineBind = (
	program: CompiledWrite,
	change: ParsedChangeSet
): Effect.Effect<Engine.Result<BindResult, EncodingFailure | CompileError>> =>
	Effect.sync(() => {
		const members = collectInputs(program.binding.groups, change.inputs)
		return withinMessage(
			bindWrite(flightOf(servableWrite(program, unitBracket), program.frontend.codes, noAdvice), {
				members,
				params: {},
				transport: inForce(bindFrame)
			})
		)
	})
