import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import { deliveredRowsKey } from "#compiler/analysis/physical/analyze.ts"
import { keyAmong } from "#compiler/analysis/physical/props.ts"
import type { AdmittedQuery } from "#compiler/check/index.ts"
import { canonicalEquals, catchRefusal } from "#compiler/core/canonical.ts"
import type { CompileError } from "#compiler/core/errors.ts"
import type { FieldName } from "#compiler/core/field-name.ts"
import type { Certificate } from "#compiler/ir/certificate.ts"
import type { EvidenceCatalog, TemplateContext } from "#compiler/ir/evidence.ts"
import type { Narrowing } from "#compiler/ir/narrowing.ts"
import { type Certified, makePassContext, type PassContext } from "#compiler/ir/pass.ts"
import type { LogicalQuery } from "#compiler/ir/products.ts"
import type { CompletedOrder } from "#compiler/ir/rel.ts"
import { annotateQuery, type SharedAnalyses } from "#compiler/logical/annotate.ts"
import { LowerContext } from "#compiler/lower/conservative/context.ts"
import type {
	ConservativeOptions,
	DeclaredParamSlot,
	MembershipLowering,
	ReadBackLowering,
	RegionLowering
} from "#compiler/lower/conservative/types.ts"
import {
	type CtePlan,
	type CteSubject,
	ctePolicyPass
} from "#compiler/lower/optimize/cte-policy/index.ts"
import { dedupPlacement } from "#compiler/lower/optimize/dedup/pass.ts"
import type { DedupPlan } from "#compiler/lower/optimize/dedup/plan.ts"
import {
	type FramePass,
	type Framed,
	framePass,
	sequence,
	unframed
} from "#compiler/lower/optimize/demand/frame.ts"
import {
	relationalRewritePasses,
	semanticSimplificationPasses
} from "#compiler/lower/optimize/demand/phases.ts"
import { factorizedFoldPass } from "#compiler/lower/optimize/existence/index.ts"
import { graphPass } from "#compiler/lower/optimize/graph/index.ts"
import { propagatePass } from "#compiler/lower/optimize/propagate/index.ts"
import { lastPrune } from "#compiler/lower/optimize/prune/index.ts"
import { catalogPass } from "#compiler/lower/shapes/catalog/rewrite.ts"
import {
	computedOnceAt,
	OptimizedDelivery,
	type OptimizedDeliveryProgram,
	optimizedDispatch,
	ShapeState
} from "#compiler/lower/shapes/index.ts"
import {
	asItStands,
	driverCertificate,
	type PageWindow,
	pagedReads,
	windowDriver
} from "#compiler/lower/shapes/page/driver.ts"
import { noKeys, queryKeys, type StatementKeys } from "#compiler/lower/shapes/share/keyed.ts"
import { readPerRow } from "#compiler/lower/shapes/share/keys.ts"
import { type ShapeFacts, shapeFactsFromPlan } from "#compiler/lower/shapes/share/physical.ts"
import { everyParentTakes } from "#compiler/lower/shapes/take/decorrelate.ts"
import type { EmittedSql, StatementText, UnprintedSql } from "#compiler/sql/ast.ts"
import { type Emitting, sentText, type TextOf, unprintedText } from "#compiler/sql/emit.ts"

interface OptimizedOptions extends Omit<ConservativeOptions, "params" | "subject"> {
	readonly subject: OptimizedSubject
}

/** A derived relation's definition, which always wants every group. */
interface DefinitionLowering {
	readonly kind: "derivedDefinition"
}

/**
 * What is compiled: a query, read as rows or by pages; a rule's probe over its region, which reads the session's delta of its relation
 * (RegionLowering); a derived relation's definition, which always wants every group; a write program's read-back; or a
 * write filter's membership at the row its caller names.
 */
type OptimizedSubject =
	| { readonly kind: "query" }
	| PageLowering
	| RegionLowering
	| DefinitionLowering
	| ReadBackLowering
	| MembershipLowering

/**
 * A query read by pages (program/compile.ts, read "page"): a query whose windows may be driven
 * (lower/shapes/page/driver.ts), in the page's completed order (page/compile.ts completedPage), each relation's
 * unit key fields `unitOf` telling a driver's seek that reads one unit's rows.
 */
export interface PageLowering {
	readonly kind: "page"
	readonly order: CompletedOrder
	readonly unitOf: (relation: string) => ReadonlyArray<FieldName>
}

/**
 * The optimized artifact of a query, a derived relation's definition or a read-back: the one statement it sends, and
 * its parts, each statement's text `T`, its print, or none where another statement composes it
 * (lowerComposed).
 */
export interface OptimizedProgram<
	T extends StatementText = EmittedSql
> extends OptimizedDeliveryProgram<DeclaredParamSlot, T> {
	/** The query the rewrites left, whose DAG the statements lower. */
	readonly query: LogicalQuery
	/** The headings its statements read of the sources the last prune narrowed beside its DAG (prune/ lastPrune). */
	readonly narrowing: Narrowing
	readonly plan: DedupPlan
	readonly cte: CtePlan
	/** The key sets its statements compute their nodes at (lower/shapes/share/keyed.ts queryKeys). */
	readonly keys: StatementKeys
	/** How its pages' windows read its rows (lower/shapes/page/driver.ts): as they stand, but for a driven page's. */
	readonly window: PageWindow
	/**
	 * Every certificate the compilation recorded, in order: the rewrites', the catalog's, the placement's, the CTE
	 * policy's and the shapes'.
	 */
	readonly certificates: ReadonlyArray<Certificate>
}

/**
 * The query the optimized lowering takes, from a checked one: every take correlated through bind restated with its
 * correlation explicit, so it is the probe of its parent, partitioned at the parent's columns, as an attachment child's
 * take is (lower/shapes/take/decorrelate.ts), and the restated DAG annotated through `analyses`, under its evidence
 * (logical/annotate.ts): its logical keys, cardinalities and contexts derived, never stated. A compile of one query
 * passes a store of its own; a compile of several whose DAGs share nodes, a role's world views
 * (physical/derived/definition.ts DefinitionOptions `analyses`), one store for them all, so a sub-DAG two of them
 * read, a closed import, is annotated once. The conservative artifact keeps the checked DAG.
 *
 * The optimized pipeline: the optimized lowering of a checked query, its passes in a fixed order.
 *
 * The first four passes (ownership, scope and type checking, theory normalization, law specialization)
 * run before a query reaches the optimizer: the schema package, the checker, the theory and the law model. Physical
 * requests run at migration generation, never at compilation. The query passes run here, in this order:
 *
 * 1. query demand analysis (demand/): demanded fields, contribution identity, sharing boundaries;
 * 2. semantic simplification (demand/phases.ts): folding, equality propagation, branch removal, R01 fusion;
 * 3. relational rewrites: prune, R03, R07, R02, simplify, prune, R06;
 * 4. specialized lowering: the compile-target catalog (shapes/catalog) and bounded traversal specialization (graph/),
 *    then each factor a fold reads nothing of folded into its count (existence/ factorizedFoldPass), after the catalog,
 *    whose shapes read a fold's input as one contribution a row, then the constant columns (propagate/), each key a
 *    parameter fixes bound where its stored relation is read and each reference to a column held at a parameter
 *    reading it, then the last prune, which narrows the sources too, each beside the DAG, the narrowing every
 *    statement is printed through (prune/ lastPrune);
 * 5. deduplication placement (dedup/): every node's realization and every fold's input, with certificates;
 * 6. program scheduling and SQL emission: the CTE policy (cte-policy/), the shape kind table and the optimized
 *    delivery (shapes/index.ts), each statement printed through sql/emit, but a rule's judged query, which the
 *    statement that reads it prints (lowerJudged).
 *
 * The lowering trusts its own construction: the plan's obligations recomputed from the DAG, every statement's channels
 * and the alignment with the conservative artifact are properties of the test kernel that every lowering of the suites
 * is checked against (test/support/oracle/verify), never steps of a compilation.
 * Every pass records its certificates in the context's log; the context fixes the evidence context the artifact is
 * compiled for, and the pipeline refuses a conservative context: the conservative artifact is the separate oracle
 * lowering. Each pass states its measure; no rewrite loops without one.
 */
export const optimizedInput = (
	query: AdmittedQuery,
	analyses: SharedAnalyses
): Result.Result<OptimizedInput, CompileError> =>
	Result.flatMap(everyParentTakes(query), (restated) => annotatedInput(restated.query, analyses))

/**
 * What the optimized lowering takes: the query annotated, and the store of the compile's analyses it was annotated
 * through (logical/annotate.ts SharedAnalyses), under the one evidence every claim of the compile rests on, which the
 * rewrite pipeline reads its claims through after every pass (rewritePipeline): the annotated query and its evidence
 * travel together, so no claim of the compile is made under another.
 */
export interface OptimizedInput {
	readonly query: AdmittedQuery
	readonly analyses: SharedAnalyses
}

/**
 * `query` annotated through `analyses`, as the optimized lowering takes it: a query restated already, through a store
 * of its own, every node shared (optimizedInput), or a write's read-back, whose takes its write's restatement restated,
 * through the store its write's read-backs share (write/readback/lower.ts ReadBackOptions `analyses`), whose roots are
 * nodes of the write's one DAG, so a sub-DAG two read-backs read, a delta or a relation they join it to, is annotated
 * once for every read-back of the write, where each read-back's store of its own annotated it again.
 */
export const annotatedInput = (
	query: AdmittedQuery,
	analyses: SharedAnalyses
): Result.Result<OptimizedInput, CompileError> =>
	Result.map(annotateQuery(query, analyses), (annotated) => ({ query: annotated, analyses }))

/**
 * The rewrite passes up to and including specialized lowering, in normative order, under the compilation's catalog
 * (PassContext), then the constant columns over the DAG they leave, after which the last prune narrows the sources
 * (planned), once no rewrite reads two scans of one relation by their whole headings, nor any reference a column the
 * constant columns read as its value. Its catalog pass decides each correlated take(1)'s form by whether keys bound its
 * parents (lower/shapes/catalog/neighbor.ts), whatever the subject.
 */
const rewritePipeline = (analyses: SharedAnalyses): FramePass =>
	sequence("rewrite pipeline", rewritePasses(analyses))

/**
 * The rewrite pipeline's passes, each phase's in order, the one list the pipeline runs (rewritePipeline), each leaving
 * the claims of the DAG it delivers what the compile's analysis states of it (claimed): a claim is a fact the logical
 * analysis derives of a node's content (logical/annotate.ts), so no pass carries one, where a node a rewrite rebuilt kept
 * the claims its cell held before it, a key the rewrite's new structure proves claimed by no node and a proof naming
 * what the rewrite took away (test/unit/lower/rewrite/claims.test.ts).
 */
export const rewritePasses = (analyses: SharedAnalyses): ReadonlyArray<FramePass> =>
	[
		...semanticSimplificationPasses,
		...relationalRewritePasses,
		unframed(catalogPass(analyses)),
		graphPass,
		factorizedFoldPass,
		propagatePass
	].map((pass) => claimed(pass, analyses))

/**
 * `pass`, the DAG it delivers annotated through the compile's analyses (`analyses`), which read every node an earlier
 * analysis of the compile annotated as it stands, so the work is the nodes the pass built: a pass that delivers the DAG
 * it was given delivers its claims as they were. A test that runs passes runs each so (test/support/unit/lower/rewrite
 * support.ts runPasses), the claims a reader checks those the compile's analysis states.
 */
export const claimed = (pass: FramePass, analyses: SharedAnalyses): FramePass =>
	framePass(pass.name, (input, ctx) =>
		Result.flatMap(pass.framed(input, ctx), (out) =>
			out.query.dag === input.query.dag
				? Result.ok(out)
				: Result.map(annotateQuery(out.query, analyses), (query) => ({
						query,
						held: "none",
						certificates: out.certificates
					}))
		)
	)

/**
 * The last prune of the frame the rewrite passes leave (prune/ lastPrune), its DAG annotated through the compile's
 * analyses where the prune built a node, as each rewrite pass's is (claimed): a DAG whose sources alone narrow is
 * delivered as it was given, its claims as they were.
 */
const lastPruned = (
	framed: Framed,
	ctx: PassContext,
	analyses: SharedAnalyses
): Result.Result<
	{
		readonly query: LogicalQuery
		readonly narrowing: Narrowing
		readonly certificates: ReadonlyArray<Certificate>
	},
	CompileError
> =>
	Result.flatMap(lastPrune(framed, ctx), (out) =>
		out.query.dag === framed.query.dag
			? Result.ok(out)
			: Result.map(annotateQuery(out.query, analyses), (query) => ({ ...out, query }))
	)

/**
 * The shape facts of a placement, and the certificates `prior` (the passes' before them) with each of theirs that none
 * of those is, once: a fact two shapes certify alike is one certificate.
 */
const factsOf = (
	plan: DedupPlan,
	prior: ReadonlyArray<Certificate>,
	options: OptimizedOptions
): { readonly facts: ShapeFacts; readonly certificates: Array<Certificate> } => {
	const certificates = [...prior]
	const facts = shapeFactsFromPlan(plan, {
		derivedDefinition: options.subject.kind === "derivedDefinition",
		certify: (certificate) => {
			if (!certificates.some((c) => canonicalEquals(c, certificate))) {
				certificates.push(certificate)
			}
		}
	})
	return { facts, certificates }
}

/**
 * What the CTE policy reads a subject as (cte-policy CteSubject): a write filter's membership, a statement asked of one
 * row its caller names; every other subject, a query's read as rows or by pages among them, as one of its own.
 */
const cteSubject = (subject: OptimizedSubject): CteSubject => {
	switch (subject.kind) {
		case "membership":
			return "atRow"
		case "query":
		case "page":
		case "ruleRegion":
		case "derivedDefinition":
		case "readBack":
			return "other"
	}
}

/**
 * How a subject's pages read its rows (lower/shapes/page/driver.ts): a page's driven by the driver its root meets, on
 * the physical analysis's keys and the catalog's containments in the compilation's context, its certificate recorded;
 * as they stand for every other subject and a page no driver drives.
 */
const pageWindow = (
	query: LogicalQuery,
	plan: DedupPlan,
	ctx: PassContext,
	subject: OptimizedSubject
): Certified<PageWindow> => {
	const root = query.dag.root
	if (subject.kind !== "page" || root.kind !== "OrderedResult") {
		return { value: asItStands, certificates: [] }
	}
	const driver = windowDriver(root, subject.order, {
		context: ctx.evidenceContext,
		containments: ctx.catalog.containments,
		unitOf: subject.unitOf,
		keyAmong: (base, fields) => {
			const key = keyAmong(plan.analysis.of(base).props, fields)
			return key === undefined
				? undefined
				: {
						columns: key.columns,
						grounds: { premises: key.just.premises, context: key.just.context }
					}
		}
	})
	return driver === undefined
		? { value: asItStands, certificates: [] }
		: { value: { kind: "driven", driver }, certificates: [driverCertificate(root, driver)] }
}

/**
 * What the optimized delivery lowers: the query the rewrites left, the narrowing of its sources the last prune left
 * beside it, its deduplication placement, its CTE plan, the shape facts of its placement, the key sets its statements
 * compute their nodes at, and how its pages' windows read its rows.
 */
interface Planned {
	readonly query: LogicalQuery
	readonly narrowing: Narrowing
	readonly plan: DedupPlan
	readonly cte: CtePlan
	readonly facts: ShapeFacts
	readonly keys: StatementKeys
	readonly window: PageWindow
	/**
	 * Every certificate the passes made, in the order they made them, then each shape fact's (factsOf) as the plan and
	 * its delivery certify it: a shape certifies where its delivery lowers it (lower/shapes/vector's search), after the
	 * plan, so the list is read once the delivery has run.
	 */
	readonly certificates: ReadonlyArray<Certificate>
}

/** The passes of the optimized lowering before its delivery, in their order (the header's 1 to 6). */
const planned = (
	input: OptimizedInput,
	ctx: PassContext,
	options: OptimizedOptions
): Result.Result<Planned, CompileError> => {
	const pruned = Result.flatMap(
		rewritePipeline(input.analyses).framed(
			{ query: input.query, held: "none", certificates: [] },
			ctx
		),
		(framed) => lastPruned(framed, ctx, input.analyses)
	)
	if (!pruned.ok) {
		return pruned
	}
	const { query, narrowing } = pruned.value
	const placed = dedupPlacement.run({ dag: query.dag }, ctx)
	if (!placed.ok) {
		return placed
	}
	const plan = placed.value.value
	const policy = ctePolicyPass(
		cteSubject(options.subject),
		narrowing,
		(node) => defined(plan.realization[node.id], "every node's realization, the placement's"),
		deliveredRowsKey(plan.analysis),
		readPerRow
	).run(query, ctx)
	if (!policy.ok) {
		return policy
	}
	const cte = policy.value.value.cte
	const { facts, certificates } = factsOf(
		plan,
		[...pruned.value.certificates, ...placed.value.certificates, ...policy.value.certificates],
		options
	)
	const window = pageWindow(query, plan, ctx, options.subject)
	for (const certificate of window.certificates) {
		certificates.push(certificate)
	}
	/** A derived relation's definition wants every row: none of its nodes is computed at keys. */
	const keys =
		options.subject.kind === "derivedDefinition"
			? noKeys
			: queryKeys(query.dag, narrowing, cte, facts, pagedReads(window.value))
	return Result.ok({
		query,
		narrowing,
		plan,
		cte,
		facts,
		keys,
		window: window.value,
		certificates
	})
}

/** The optimized delivery of the planned query, in a lowering context of its own, its statements' texts `text`'s. */
const delivery = <T extends StatementText>(
	p: Planned,
	options: OptimizedOptions,
	text: TextOf<T>
): OptimizedDelivery<never, T> => {
	const state = new ShapeState(p.cte, p.keys)
	const lowering: ConservativeOptions = {
		names: options.names,
		params: p.query.params,
		/** A derived relation's definition lowers as a query. */
		subject:
			options.subject.kind === "derivedDefinition" || options.subject.kind === "page"
				? { kind: "query" }
				: options.subject
	}
	const dispatching = optimizedDispatch(p.facts, state)
	/**
	 * A node the statement computes once, its CTE (at its key set or whole) or a union or a fold in place at its key
	 * set, is read there by every read of it (computedAt).
	 */
	const cx = new LowerContext(
		p.query.dag,
		p.narrowing,
		lowering,
		dispatching.dispatch,
		state.evaluationHolding,
		dispatching.carrying
	).withComputedAt((node) => computedOnceAt(state.placement(node)))
	return new OptimizedDelivery<never, T>(cx, p.facts, state, text)
}

/**
 * The optimized lowering of a checked query, its passes run in a fresh context: its one statement and its parts, each
 * statement's text `text`'s, and every certificate its passes made.
 */
const optimizedLowering = <T extends StatementText>(
	input: OptimizedInput,
	options: CompilationOptions,
	text: TextOf<T>
): Result.Result<OptimizedProgram<T>, CompileError> => {
	const ctx = makePassContext({ evidenceContext: options.context, catalog: options.catalog })
	return Result.flatMap(planned(input, ctx, options), (p) =>
		Result.map(
			catchRefusal(() => delivery(p, options, text).optimizedProgram(p.query.dag.root)),
			(delivered) => ({
				...delivered,
				query: p.query,
				narrowing: p.narrowing,
				plan: p.plan,
				cte: p.cte,
				keys: p.keys,
				window: p.window,
				certificates: [...p.certificates]
			})
		)
	)
}

/** What a compilation lowers under: its subject and names, the execution context and the catalog. */
interface CompilationOptions extends OptimizedOptions {
	/** The execution context the artifact is compiled for. */
	readonly context: TemplateContext
	/**
	 * The installed constraints behind declared keys and containments, named as ownership installs them: every pass of
	 * the compilation proves over this one catalog.
	 */
	readonly catalog: EvidenceCatalog
}

/**
 * What `lowerOptimized` lowers and prints: a query, its pages', bound under `binding`, its transaction's (sql/emit.ts
 * Emitting); never a rule's judged query, a write filter's membership, a derived relation's definition or a read-back,
 * which another statement composes or a compile keeps across the transactions that send it (lowerComposed).
 */
export interface LowerOptimizedOptions extends CompilationOptions {
	readonly subject: Exclude<OptimizedSubject, ComposedSubject>
	readonly binding: Emitting
}

/** The optimized lowering in a fresh optimized context: the entry the differential suites and the program package use. */
export const lowerOptimized = (
	input: OptimizedInput,
	options: LowerOptimizedOptions
): Result.Result<OptimizedProgram, CompileError> =>
	optimizedLowering(input, options, sentText(options.binding))

/**
 * A subject whose statement is never printed where it is lowered: a rule's judged query, read by the judge's statement
 * through the deltas' readers (physical/ddl/deltas.ts headed), each delta a CTE of its name no statement holds; a write
 * filter's membership, read in an EXISTS of the statement that asks it at its row, which it names by that statement's
 * alias; a derived relation's definition, which its view, its fill and its upkeep compose
 * (physical/derived/definition.ts); and a read-back, which a compile keeps across the writes that send it, riding its
 * write's single statement, which reads the write's CTEs, or printed where its write places it under its write's
 * transaction's scope (write/readback/lower.ts lowerReadBack).
 */
export type ComposedSubject =
	| RegionLowering
	| MembershipLowering
	| ReadBackLowering
	| DefinitionLowering

/** What a composed statement is lowered under: the optimized lowering's options, its subject a composed one. */
export interface LowerComposedOptions extends CompilationOptions {
	readonly subject: ComposedSubject
}

/**
 * A query whose statement another statement composes, lowered as `lowerOptimized` lowers it, by the same passes and
 * the same delivery, each statement's text none (UnprintedSql): its names may be bound by the composing statement
 * alone, so a print of it apart would read names nothing binds (sql/scope.ts), and the composing statement is its one
 * print.
 */
export const lowerComposed = (
	input: OptimizedInput,
	options: LowerComposedOptions
): Result.Result<OptimizedProgram<UnprintedSql>, CompileError> =>
	optimizedLowering(input, options, unprintedText)
