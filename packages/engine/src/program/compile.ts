import * as Result from "@bjornpagen/grizzle-text/base/result"
import { importLabels, servedDerivations } from "#compiler/analysis/derived/served.ts"
import type { CheckedSchema } from "#compiler/analysis/schema.ts"
import { clockParams, sourcedParams } from "#compiler/check/clock.ts"
import { type AdmittedQuery, checkQuery } from "#compiler/check/index.ts"
import { CheckSession } from "#compiler/check/session.ts"
import { canonicalEquals, catchRefusal } from "#compiler/core/canonical.ts"
import { type CompileError, malformedDescription } from "#compiler/core/errors.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import type { ClockBinding, ClockSource } from "#compiler/ir/clock.ts"
import { noneWritten, servedQuery } from "#compiler/ir/derived.ts"
import { isOrderedQuery, type QueryDesc } from "#compiler/ir/desc.ts"
import type { TemplateContext } from "#compiler/ir/evidence.ts"
import type { PhysicalNames } from "#compiler/ir/physical.ts"
import {
	type CallerParamDecl,
	type ClockParamDecl,
	callerParams,
	clockedParams,
	type LogicalQuery,
	type ProgramArtifacts
} from "#compiler/ir/products.ts"
import type { Heading, RootedDag } from "#compiler/ir/rel.ts"
import { evidenceCatalog } from "#compiler/laws/model/catalog.ts"
import {
	analyzeLogical,
	keptNodes,
	type LogicalEnv,
	SharedAnalyses,
	analyzedRooted
} from "#compiler/logical/annotate.ts"
import type { ProgramDelivery } from "#compiler/lower/conservative/types.ts"
import {
	lowerOptimized,
	type OptimizedProgram,
	optimizedInput,
	type PageLowering
} from "#compiler/lower/optimize/pipeline.ts"
import {
	completedPage,
	statedOrderOf,
	type TemplateRead
} from "#compiler/lower/shapes/page/compile.ts"

import { type SpecifiedArtifact, specifiedProgram } from "#compiler/lower/template.ts"
import { roleGrants } from "#compiler/physical/ddl/roles.ts"
import { levelSchema, type QueryInput, type SchemaInput } from "#compiler/program/input.ts"
import type { SchemaArtifacts } from "#compiler/program/schema.ts"
import type { Owned } from "#compiler/schema/own.ts"
import { type Emitting, readAdmitted } from "#compiler/sql/emit.ts"
import { AdviceScope } from "#compiler/sql/naming.ts"

export interface QueryTemplate extends ProgramArtifacts {
	readonly kind: "query" | "ordered"
	/** The public result heading. */
	readonly heading: Heading
	/** The declared parameters a call supplies: every one but those its member binds to the database's clock. */
	readonly params: ReadonlyArray<CallerParamDecl>
	/**
	 * The declared parameters its member binds to the database's clock, which its statement prints as the reading, cast
	 * as a placeholder of each is: none but a clocked read's.
	 */
	readonly clocked: ReadonlyArray<ClockParamDecl>
	/** How the runtime delivers the result. */
	readonly delivery: ProgramDelivery
	/**
	 * How the template is read (CompileQueryOptions read): as rows, or as pages, with the page its compile completed over
	 * `programs.checked` (lower/shapes/page/compile.ts completedPage), which the page compiler reads and never derives
	 * again (pageInputOf).
	 */
	readonly reading: TemplateRead
	/**
	 * The optimized lowering, its statement's AST included, for inspection; and the checked query it lowers, each
	 * attachment judged (rel.ts Attach judged), which a page's order is completed over.
	 */
	readonly programs: {
		readonly optimized: OptimizedProgram
		readonly checked: LogicalQuery
	}
	/**
	 * The optimized artifact as the runtime binds, sends and decodes it: its statement with the spec emitted from it, of
	 * which `optimized` is the spec, and its parts.
	 */
	readonly run: SpecifiedArtifact
	/**
	 * The checked query's DAG annotated under the template's evidence: its context, the schema's containments, its
	 * relations' declared keys and its derived relations' inherited keys. The reader reads the root's cardinality here
	 * (adapter/reader/eligibility.ts); every attachment's delivered type it judges is on the lowered programs' Attach
	 * nodes (ir/rel.ts Attach judged).
	 */
	readonly analyzed: RootedDag
}

/**
 * How a template is read: as rows or as pages. Who reads it is the schema it compiles against: a role's template
 * reads the role's views, and the role's artifacts name them (program/schema.ts).
 */
export interface TemplateReading {
	readonly read: "rows" | "page"
}

export interface CompileQueryOptions extends TemplateReading {
	/** The execution context the template is compiled for. */
	readonly context: TemplateContext
	/**
	 * The parameters the query's served member binds to the database's clock (check/clock.ts clockParams), which the
	 * template's statement prints as the reading itself: none but a clocked read's.
	 */
	readonly clock: ClockBinding
	/**
	 * Where the template's readings of the clock count from (ir/clock.ts ClockSource): a moved clock's declares the
	 * clock's stated instant after the query's own parameters, which a clocked member's call states; the transaction's
	 * for every query a served file serves.
	 */
	readonly source: ClockSource
	/** The schema's artifacts: its installed names, law model and evidence catalog (program/schema.ts). */
	readonly artifacts: SchemaArtifacts
}

/**
 * The schema a caller names a query's compile against (querySchema): one it parsed where it was given (`named`), or
 * none (`own`), so the query compiles against the schema it was built over.
 */
export type NamedSchema =
	| { readonly kind: "named"; readonly schema: SchemaInput }
	| { readonly kind: "own" }

/** No schema named: the query compiles against its own (NamedSchema `own`). */
export const ownSchema: NamedSchema = Object.freeze({ kind: "own" })

/**
 * The schema a query compiles against: for a query value the caller names no schema for, the one it was built over,
 * which a fragment is not, since it installs nothing; otherwise the one the caller names, parsed where it was given,
 * which a query value's own schema or fragment must be a level of, held to a role's owner's rows (program/input.ts levelSchema). A
 * bare Description carries no schema
 * and compiles against the named one.
 */
const schemaOfInput = (
	input: QueryInput,
	named: NamedSchema
): Result.Result<SchemaInput, CompileError> => {
	switch (input.kind) {
		case "built":
			if (named.kind === "named") {
				return levelSchema(input.schema, named.schema, SourceLoc("compile", []))
			}
			return input.schema.kind === "fragment"
				? Result.err(
						malformedDescription(
							SourceLoc("compile", []),
							"the query's schema: a query over a fragment compiles against a schema that lists the fragment, which the caller names"
						)
					)
				: Result.ok(input.schema)
		case "described":
			return named.kind === "own"
				? Result.err(
						malformedDescription(
							SourceLoc("compile", []),
							"the query's schema: a bare Description carries none, and compiles against a schema the caller names"
						)
					)
				: Result.ok(named.schema)
	}
}

/**
 * A query's Description, its schema chosen (schemaOfInput): what compileQuery compiles. querySchema is its one maker, so
 * a compilation never skips the level choice; the caller's value was parsed once, by queryInput.
 */
interface QuerySource {
	readonly desc: QueryDesc
}

/**
 * The level choice of a query (schemaOfInput): its source, which compileQuery compiles, and the schema chosen, which a
 * caller building the artifacts the query compiles over reads (program/schema.ts schemaArtifacts).
 */
export interface SchemaChoice {
	readonly source: QuerySource
	readonly schema: SchemaInput
}

/**
 * The query's source and the schema it compiles against (schemaOfInput): the one place the choice is made, which every
 * compilation of the query goes through before compileQuery.
 */
export const querySchema = (
	input: QueryInput,
	schema: NamedSchema
): Result.Result<SchemaChoice, CompileError> =>
	Result.map(schemaOfInput(input, schema), (chosen): SchemaChoice => ({
		source: { desc: input.desc },
		schema: chosen
	}))

/**
 * How a query's template is read, read as `read` (TemplateReading): as rows, or as pages, its page completed over the
 * served query `checked` (lower/shapes/page/compile.ts completedPage) in the order its Description states
 * (statedOrderOf), once, before any lowering; a query no page reads refused at once: a Description that states no
 * orderBy, a checked root that is no ordered result, or an order no page completes.
 */
const readingOf = (
	read: TemplateReading["read"],
	checked: AdmittedQuery,
	desc: QueryDesc,
	names: PhysicalNames
): Result.Result<TemplateRead, CompileError> => {
	switch (read) {
		case "rows":
			return Result.ok({ kind: "rows" })
		case "page":
			return Result.flatMap(statedOrderOf(desc, SourceLoc("query", [])), (stated) =>
				Result.map(completedPage({ checked, names, stated }), (completed): TemplateRead => ({
					kind: "page",
					completed
				}))
			)
	}
}

/**
 * What a query's statements are lowered as (lower/optimize/pipeline.ts PageLowering), read as `reading`: its rows, or
 * its pages, in the order its pages compare by, which a window's driver is read in, with each relation's unit key
 * fields.
 */
const loweringOf = (
	reading: TemplateRead,
	owned: Owned
): PageLowering | { readonly kind: "query" } => {
	switch (reading.kind) {
		case "rows":
			return { kind: "query" }
		case "page":
			return {
				kind: "page",
				order: reading.completed.order,
				unitOf: (relation) => owned.unitOf.get(relation)?.fields ?? []
			}
	}
}

/**
 * What a read's statements are bound under (sql/emit.ts Emitting): a scope of its own, its transaction's, and the
 * catalog of the installation its artifacts name, a role's world views among it (program/schema.ts SchemaArtifacts
 * `catalog`); a
 * role's served under its grants (physical/ddl/roles.ts roleGrants), every statement held to them (sql/grants.ts).
 */
export const readBinding = (
	artifacts: Pick<SchemaArtifacts, "laws" | "world" | "catalog">
): Emitting =>
	artifacts.world.kind === "role"
		? {
				kind: "served",
				scope: new AdviceScope(),
				catalog: artifacts.catalog,
				grants: roleGrants(artifacts.laws, artifacts.world.checked.world),
				admits: readAdmitted
			}
		: { kind: "advised", scope: new AdviceScope(), catalog: artifacts.catalog }

/**
 * A query's check as a role's served read makes it (compileQuery), made ahead of that read's compile by generate's
 * workload plan, on the role's reader (program/workload/compile.ts plannedRead), and handed to the compile through the
 * plan's hand-offs (program/workload/planned.ts PlannedFrontends takeCheck): the checked schema it was checked over,
 * the Description it checked, how it was read and the clock binding it was checked under, and the admitted query with
 * the session that checked it, a fresh one's, whose closed imports the served statement holds to its tables
 * (importLabels).
 */
export interface CheckedRead {
	readonly over: CheckedSchema
	readonly desc: QueryDesc
	readonly read: TemplateReading["read"]
	readonly clock: ClockBinding
	readonly admitted: AdmittedQuery
	readonly session: CheckSession
}

/**
 * The check a read's compile starts from (compileQuery): one generate's workload plan made of it and handed on
 * (`planned`, planned.ts PlannedFrontends takeCheck), which the compile lowers where it is the check it would make, or
 * none (`own`), so the compile checks the query itself.
 */
export type PriorCheck =
	| { readonly kind: "planned"; readonly checked: CheckedRead }
	| { readonly kind: "own" }

/** No check handed on: the compile checks its query itself (PriorCheck `own`). */
export const ownCheck: PriorCheck = Object.freeze({ kind: "own" })

/**
 * The check of `source` over `read`, the checked schema it is checked against, that compileQuery lowers, with the session
 * it was made in: `prior`'s planned check, where it checked the same Description over the same checked schema, read alike under the
 * same clock binding, the check this compile would make, since checkQuery reads nothing else of its options but the
 * label, `query` alike, and its session, a fresh one in both; its own otherwise, so a check made over another checked
 * schema or clock is made again. A plan and its served compile read one RoleReaders, so a read the plan checked on its
 * role's reader is compiled over that reader's checked schema (program/workload/reads.ts RoleReaders readerRole).
 */
const sourceCheck = (
	read: CheckedSchema,
	source: QuerySource,
	options: CompileQueryOptions,
	prior: PriorCheck
): {
	readonly checked: Result.Result<AdmittedQuery, CompileError>
	readonly session: CheckSession
} => {
	if (prior.kind === "planned") {
		const planned = prior.checked
		if (
			planned.over === read &&
			planned.desc === source.desc &&
			planned.read === options.read &&
			canonicalEquals(planned.clock, options.clock)
		) {
			return { checked: Result.ok(planned.admitted), session: planned.session }
		}
	}
	const session = CheckSession.own()
	return {
		checked: checkQuery(read, source.desc, {
			read: options.read,
			label: "query",
			clock: options.clock,
			session
		}),
		session
	}
}

/**
 * Compiling a query into its template.
 *
 * A template is compiled for one execution context, `snapshot` (Db reads, which may rely on lawful committed-snapshot
 * evidence) or `transaction` (inside a write transaction, as read-backs are, immediate evidence only), and every
 * execution of it runs in that context. It carries the optimized lowering (lower/optimize/pipeline.ts), whose rewrites
 * rest on the evidence the context admits. The conservative lowering, which relies on no evidence at all, is the test
 * kernel's oracle baseline (test/support/oracle/verify), built from the template's checked query there and never here.
 *
 * The template records what it rests on: its certificates, each naming the constraint premises its proof uses and the
 * evidence context it needs, from the schema's catalog (laws/model/catalog.ts evidenceCatalog). No parameter value enters a
 * template.
 *
 * The template of a query's source (querySchema), whose artifacts `options` carries, its check `prior`'s planned one where that is
 * the check it would make (sourceCheck).
 */
export const compileQuery = (
	source: QuerySource,
	options: CompileQueryOptions,
	prior: PriorCheck
): Result.Result<QueryTemplate, CompileError> => {
	const { context, artifacts } = options
	/** The checked schema the query is checked against, its artifacts' own: a role's, over its base, or reality's. */
	const read = artifacts.world.kind === "role" ? artifacts.world.checked : artifacts.checked
	const { checked: checkedQuery, session } = sourceCheck(read, source, options, prior)
	if (!checkedQuery.ok) {
		return checkedQuery
	}
	/** The label of each closed import the query's check built, which a served statement holds to its tables
	 * (analysis/derived/served.ts). */
	const imports = importLabels(checkedQuery.value.dag, session)
	const params = clockParams(checkedQuery.value.params, options.clock, "clocked")
	if (!params.ok) {
		return params
	}
	const checked: AdmittedQuery = {
		...checkedQuery.value,
		params: sourcedParams(params.value, options.source)
	}
	/** The evidence the read is judged and lowered under: its context and the theory's containments, read and write
	 * alike (write/frontend/compile.ts transactionEvidence), so the analyses after each rewrite state what it does. */
	const evidence: LogicalEnv = {
		context,
		containments: artifacts.laws.theory.evidence.containments,
		keyedViews: true
	}
	const analyzed = analyzeLogical(checked.dag, evidence, keptNodes([]))
	if (!analyzed.ok) {
		return analyzed
	}
	/**
	 * The checked query with each attachment judged as the template's analysis judges it (rel.ts Attach judged): what
	 * the lowering takes, so every Attach node of its program carries the delivered type the reader delivers.
	 */
	const judged: AdmittedQuery = {
		...checked,
		dag: analyzedRooted(checked.dag, analyzed.value, "judged")
	}
	/**
	 * The judged query as the lowering reads it (ir/derived.ts servedQuery), which its optimized artifact, its pages
	 * (lower/shapes/page/compile.ts) and its conservative artifact lower: a snapshot read reads each stored derived
	 * relation's table, current at every COMMIT; a read inside a write's transaction reads through its definition each
	 * one whose holders the schema's writes may write, since the transaction may have written what that table's upkeep
	 * replaces only at its COMMIT (analysis/schema.ts CheckedSchema serves, writable).
	 */
	const rows = read.rows(context === "snapshot" ? noneWritten : read.writable)
	const served = servedQuery(judged, rows)
	servedDerivations({
		schema: read,
		rows,
		checked: judged.dag,
		served: served.dag,
		imports,
		member: "a served read"
	})
	/** How it is read, a page read's page completed here, or refused, before any lowering. */
	const reading = readingOf(options.read, served, source.desc, artifacts.reads)
	if (!reading.ok) {
		return reading
	}
	/** The query as the optimized lowering takes it (optimizedInput), annotated under the read's evidence, through a store
	 * of its own. */
	const rewritten = optimizedInput(served, new SharedAnalyses(evidence, () => true))
	if (!rewritten.ok) {
		return rewritten
	}
	const lowered = lowerOptimized(rewritten.value, {
		binding: readBinding(artifacts),
		names: artifacts.reads,
		subject: loweringOf(reading.value, read.owned),
		catalog: evidenceCatalog(artifacts),
		context
	})
	if (!lowered.ok) {
		return lowered
	}
	const optimized = lowered.value
	const run = catchRefusal(() => specifiedProgram(optimized, artifacts.reads.codes))
	if (!run.ok) {
		return run
	}
	const template: QueryTemplate = {
		kind: isOrderedQuery(source.desc) ? "ordered" : "query",
		context,
		optimized: [run.value.statement.spec],
		certificates: optimized.certificates,
		heading: checked.dag.root.heading,
		params: callerParams(checked.params),
		clocked: clockedParams(checked.params),
		delivery: optimized.delivery,
		reading: reading.value,
		programs: { optimized, checked: served },
		run: run.value,
		analyzed: analyzedRooted(checked.dag, analyzed.value, "node")
	}
	return Result.ok(template)
}
