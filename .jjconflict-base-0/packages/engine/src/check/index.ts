import * as Result from "@bjornpagen/grizzle-text/base/result"
import { pipelinedOverSearch } from "#compiler/check/approximate/attach.ts"
import {
	Checker,
	type CheckCommon,
	type CheckerOptions,
	type CheckOptions
} from "#compiler/check/checker.ts"
import { validateQueryStructure } from "#compiler/check/description.ts"
import { refuseApproximate } from "#compiler/check/fail.ts"
import { checkMemberHeading } from "#compiler/check/member.ts"
import { resolveImport, resolveQuery } from "#compiler/check/params.ts"
import type { MemberRelation, SchemaReading } from "#compiler/check/schema.ts"
import type { CheckSession } from "#compiler/check/session.ts"
import { nominal } from "#compiler/core/brand.ts"
import { catchRefusal, unwrap } from "#compiler/core/canonical.ts"
import type { CompileError } from "#compiler/core/errors.ts"
import { childLoc, SourceLoc } from "#compiler/core/loc.ts"
import { noClock } from "#compiler/ir/clock.ts"
import { rooted } from "#compiler/ir/dag.ts"
import type { FactsOp, InferredQuery, ReadBackDesc } from "#compiler/ir/desc.ts"
import type { LogicalQuery } from "#compiler/ir/products.ts"
import type { RootedDag } from "#compiler/ir/rel.ts"

export type { CheckOptions } from "#compiler/check/checker.ts"
export { CheckSession } from "#compiler/check/session.ts"

declare const admittedQueryBrand: unique symbol

/**
 * A query whose whole holds the checker's admission rule (check/approximate/attach.ts pipelinedOverSearch): no
 * attachment that must be a statement of its own attaches to a statement whose rows read an approximate search. The
 * optimized lowering takes only this (lower/optimize/pipeline.ts lowerOptimized), so its rows statements fuse every
 * attachment exactly when their rows read a search, and no pipelined attachment's statement runs a search again. `admit` is its one parse, which every entry point of the checker runs and
 * admitQuery offers a query the checker did not hand over; a restatement that spreads an admitted query with a new
 * DAG keeps it.
 */
export type AdmittedQuery = LogicalQuery & { readonly [admittedQueryBrand]: true }

const admitted = nominal<LogicalQuery, AdmittedQuery>()

/** `query`, admitted, or refused at `loc` as UnsupportedOperation. */
const admit = (query: LogicalQuery, loc: SourceLoc): AdmittedQuery => {
	const overSearch = pipelinedOverSearch(query.dag.root)
	if (overSearch !== undefined) {
		refuseApproximate(loc, overSearch)
	}
	return admitted(query)
}

/**
 * The admission of a query the checker did not hand over itself, such as a read-back's root restated as a query of
 * its write's DAG (write/readback/lower.ts), refused at `loc` where the rule fails.
 */
export const admitQuery = (
	query: LogicalQuery,
	loc: SourceLoc
): Result.Result<AdmittedQuery, CompileError> => catchRefusal(() => admit(query, loc))

/**
 * One check of a decoded description: every parameter is of its declared type, so one pass types them all. The
 * admission rule is a property of the whole query, refused here so that both lowerings accept the same programs. A
 * rule's filter applies the schema's closed relations as the schema reads them (SchemaReading closedReads).
 */
const run = (
	schema: SchemaReading,
	desc: InferredQuery,
	options: CheckerOptions,
	loc: SourceLoc
): AdmittedQuery => {
	const resolved = resolveQuery(desc, options.session)
	const dag = new Checker(schema, options, resolved.params).root(resolved.query, loc)
	return admit({ dag, params: resolved.params.decls(loc) }, loc)
}

/**
 * The checker's entry points: scope and type checking, with resolved variables, imports and overloads, exact headings and no nullable expressions.
 *
 * - checkQuery: a query description against a schema to its LogicalQuery: the scoped relational and scalar
 *   DAG with exact headings, binding semantics, parameter declarations and non-null proofs, valid by construction (the
 *   IR's DagBuilder).
 * - checkMember: a ChangeSet member described by a query, checked as a query whose head is written into the member's
 *   relation (DescribedHeadingMismatch).
 * - checkReadBack: a read-back query, which may read the delta sources of every ordinary relation; the ChangeSet's
 *   written relations supply theirs, and every other relation's is empty.
 * - checkDefinition: a derived relation's or a role's query entry's definition, a relation whose rows are a set.
 *
 * The plug-in directories recursion/, approximate/ and refinement/ are dispatched from checker.ts at fixed paths
 * (context.ts). Every entry point returns a Result and never throws.
 *
 * A query description against a schema, as the checker reads it: a QueryDesc, decoded where it entered (ir/desc.ts
 * decodeDesc), or one grizzle writes itself, whose typed literals may state an inferred field's descriptor (ir/desc.ts
 * Inferred), so only its structure is validated here (check/description.ts), never its shape again.
 */
export const checkQuery = (
	checked: SchemaReading,
	desc: InferredQuery,
	options: CheckOptions
): Result.Result<AdmittedQuery, CompileError> =>
	Result.flatMap(
		validateQueryStructure(desc, { read: options.read, session: options.session }),
		(q) =>
			catchRefusal(() => {
				const { read, ...check } = options
				return run(checked, q, { ...check, role: { kind: read } }, SourceLoc(options.label, []))
			})
	)

/**
 * A query whose rows are a relation the database itself reads, a set no caller reads in an order (checker.ts RootRole
 * `relation`), checked over `checked` as every query is, read as rows: a take it ends in bounds them and orders nothing
 * (checker.ts rootOrder). A rule's violation, which its judge reads (analysis/theory/theory.ts ruleViolation), and a
 * relation parameter a ChangeSet binds to a query (write/frontend/compile.ts), each under its own label and clock.
 */
export const checkRelation = (
	checked: SchemaReading,
	query: InferredQuery,
	options: CheckCommon
): Result.Result<AdmittedQuery, CompileError> =>
	Result.flatMap(validateQueryStructure(query, { read: "rows", session: options.session }), (q) =>
		catchRefusal(() =>
			run(checked, q, { ...options, role: { kind: "relation" } }, SourceLoc(options.label, []))
		)
	)

/**
 * A definition, a derived relation's or a role's query entry's, checked over its base's checked schema as a relation
 * (checkRelation) under `label`, reading no clock. A role's view evaluates its definition's expressions on facts
 * outside the world too, which raises nothing, since every operation is total (scalar/compute/registry.ts Totality).
 */
export const checkDefinition = (
	base: SchemaReading,
	label: string,
	query: InferredQuery,
	session: CheckSession
): Result.Result<AdmittedQuery, CompileError> =>
	checkRelation(base, query, { label, clock: noClock, session })

/**
 * A definition read as the closed import of `query` under an empty bind map, over `base`, in `session` (Checker
 * `closedImport`): the very node every query `session` checks over `base` reads where it imports `query` so, checked
 * once for the compile, `label` naming it to the checker where this check is its first, and admitted as a query of its
 * own, rooted there. A definition's rows are a set, as an import's are: a take it ends in bounds them and orders nothing.
 * A canonical relation's definition and its form are this query's (analysis/derived/canonical.ts), so the relation its
 * readers import and the relation the installation stores are one node, checked once.
 */
export const checkClosedImport = (
	base: SchemaReading,
	label: string,
	query: InferredQuery,
	session: CheckSession
): Result.Result<StatedImport, CompileError> => {
	const options: CheckerOptions = { role: { kind: "relation" }, label, clock: noClock, session }
	return Result.flatMap(validateQueryStructure(query, { read: "rows", session }), (q) =>
		catchRefusal(() => {
			const loc = SourceLoc(label, [])
			const imported = Checker.closedImport(base, options, resolveImport(q, session), loc)
			return {
				checked: admit({ dag: rooted([imported.node]), params: [] }, loc),
				stated: rooted([imported.stated])
			}
		})
	)
}

/**
 * A closed import checked (checkClosedImport): its query as checked, completed, and its DAG as its check stated it
 * (check/complete.ts statedRoot), each merge's projection with the outputs its check stated: what a canonical relation
 * is named by and what its table means (analysis/schema.ts CheckedSchema, physical/derived/meaning.ts).
 */
export interface StatedImport {
	readonly checked: AdmittedQuery
	readonly stated: RootedDag
}

/** A read-back of a ChangeSet. */
export const checkReadBack = (
	checked: SchemaReading,
	readBack: ReadBackDesc,
	options: CheckCommon
): Result.Result<AdmittedQuery, CompileError> =>
	checkQuery(checked, readBack.query, { ...options, read: "readBack" })

/**
 * A ChangeSet member described by a query, with the relation it writes, which its writer resolved by the member's name
 * (write/frontend/compile.ts): an ordinary relation, or a role's writable query entry; a closed or derived relation,
 * which no ChangeSet writes, is refused there.
 */
export interface DescribedMember {
	readonly op: FactsOp
	readonly relation: MemberRelation
	readonly query: InferredQuery
	/** The fields of the relation no member writes that the member's head carries filled already, by the host into
	 * its slot before the slot is encoded: a query entry's fill's owner counts and ends, which the host draws for a fresh
	 * owner (write/frontend/compile.ts `owned`), and its key generations, which it computes from their reads
	 * (write/normalize); none for a ChangeSet's own member, whose head states no such field. */
	readonly filled: ReadonlySet<string>
	readonly loc: SourceLoc
}

/** A member's LogicalQuery over its structurally valid query `q`, its head checked against the relation. */
const memberQuery = (
	checked: SchemaReading,
	member: DescribedMember,
	q: InferredQuery,
	options: CheckCommon
): AdmittedQuery => {
	const { relation, op, filled, loc } = member
	const query = run(
		checked,
		q,
		{ ...options, role: { kind: "member", target: { relation, op } } },
		childLoc(loc, "query")
	)
	checkMemberHeading(query, relation, filled, loc)
	return query
}

/**
 * A described member's LogicalQuery, with its head checked against the relation (DescribedHeadingMismatch): a
 * ChangeSet's member, or a query entry's fill (write/frontend/entry.ts fillQuery), which the front end builds from the
 * role's checked entry, its relation parameter the unit relation, of no field, for an entry of no head field, which no
 * author declares.
 */
export const checkMember = (
	checked: SchemaReading,
	member: DescribedMember,
	options: CheckCommon
): Result.Result<AdmittedQuery, CompileError> =>
	catchRefusal(() =>
		memberQuery(
			checked,
			member,
			unwrap(validateQueryStructure(member.query, { read: "rows", session: options.session })),
			options
		)
	)
