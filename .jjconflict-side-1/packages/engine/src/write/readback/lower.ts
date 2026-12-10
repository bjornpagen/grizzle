import type { CheckedEntry } from "#compiler/analysis/schema.ts"
import { clockInstant } from "#compiler/check/clock.ts"
import { admitQuery } from "#compiler/check/index.ts"
import { everyProperty, unwrap } from "#compiler/core/canonical.ts"
import { ownedDigest } from "#compiler/core/fingerprint.ts"
import type { ParamId } from "#compiler/core/ids.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import type { DagTemplates } from "#compiler/ir/dag-digest.ts"
import { dagDigest, rooted, topoOrder } from "#compiler/ir/dag.ts"
import type { PhysicalNames } from "#compiler/ir/physical.ts"
import type { ParamDecl } from "#compiler/ir/products.ts"
import type { Delivered, DeltaSide, RelNode } from "#compiler/ir/rel.ts"
import type { ReadBack } from "#compiler/ir/write.ts"
import { type CatalogSchema, evidenceCatalog } from "#compiler/laws/model/catalog.ts"
import type { LawModel } from "#compiler/laws/model/model.ts"
import type { SharedAnalyses } from "#compiler/logical/annotate.ts"
import type {
	BoundCarrierOf,
	DeclaredParamSlot,
	DeltaRelation,
	ReadBackAdmission
} from "#compiler/lower/conservative/types.ts"
import { annotatedInput, lowerComposed } from "#compiler/lower/optimize/pipeline.ts"
import { type OptimizedDeliveryProgram, sentStatement } from "#compiler/lower/shapes/index.ts"
import type { EmittedSql, StatementText, UnprintedSql } from "#compiler/sql/ast.ts"
import type { Emitting } from "#compiler/sql/emit.ts"
import type { NameSupplyStart } from "#compiler/sql/naming.ts"
import { type CarrierColumn, headingColumn } from "#compiler/write/carriers/carriers.ts"
import type { WriteNames } from "#compiler/write/insert/statement.ts"
import { type DeltaHeld, deltaTarget } from "#compiler/write/readback/deltas.ts"
import { breachGuard } from "#compiler/write/refusal.ts"

interface ReadBackOptions {
	/** The installed names, whose schema holds the refusal function a breach raises through. */
	readonly names: WriteNames
	/** The names the read-back reads its relations under: reality's own, or a role's views. */
	readonly reads: PhysicalNames
	readonly params: ReadonlyArray<ParamDecl>
	/** The schema's law model and views, whose immediate keys and containments are the read-back's evidence. */
	readonly schema: CatalogSchema
	/** The query entries whose deltas the read-backs name, by name (`WriteFrontend.deltaEntries`). */
	readonly entries: ReadonlyMap<string, CheckedEntry>
	/** The templates of the write's compile, which a read-back's digest and lowering read (ReadBackLowering `templates`). */
	readonly templates: DagTemplates
	/** Where its InputSets of the relation parameters its ChangeSet binds to queries read (ReadBackLowering `bound`). */
	readonly bound: BoundCarrierOf
	/** What a read-back placed as a statement of its own is bound under: its write's (sql/emit.ts Emitting). */
	readonly binding: Emitting
	/**
	 * The store every read-back of the write's compile is annotated through (lower/optimize/pipeline.ts
	 * annotatedInput), made with its write's evidence (write/frontend/compile.ts transactionEvidence of `schema`'s law
	 * model) and dropped with the compile: the read-backs' roots are nodes of the write's one DAG, so each sub-DAG they
	 * share is annotated once.
	 */
	readonly analyses: SharedAnalyses
}

/** Where a read-back's Delta nodes read each delta it names, by the relation the Delta names and its side. */
export type DeltasOf = (relation: string, side: DeltaSide) => DeltaRelation | undefined

/** The column of `heading`, a delta CTE's or a carrier's, that holds the relation field `field`. */
const heldColumn = (heading: ReadonlyArray<CarrierColumn>, field: string): string =>
	headingColumn(heading, field, "a held delta").column

/** The delta source of `relation` from what `heldOf` holds of the relation the ChangeSet writes: the relation it holds
 * whole, each field in its column, or, for a query entry, its target's, each head field of the entry in the column of
 * the target's field it names, in a CTE of the statement making it or in its carrier; the empty relation for an empty
 * delta. */
export const deltaSourceIn = (
	relation: string,
	entries: ReadonlyMap<string, CheckedEntry>,
	heldOf: (relation: string) => DeltaHeld | undefined
): DeltaRelation | undefined => {
	const entry = entries.get(relation)
	const held = heldOf(deltaTarget(entries, relation))
	if (held === undefined) {
		return undefined
	}
	if (held.kind === "empty") {
		return held
	}
	const heading = held.kind === "cte" ? held.heading : held.carrier.heading
	const columns =
		entry === undefined
			? heading.map((c) => ({ field: c.name, column: c.column }))
			: [...entry.head].map(([head, { field }]) => ({
					field: head,
					column: heldColumn(heading, field.name)
				}))
	switch (held.kind) {
		case "cte":
			return { kind: "cte", cte: held.cte, columns }
		case "carrier":
			return {
				kind: "carrier",
				carrier: held.carrier.name,
				table: held.carrier.declaration.columns,
				columns
			}
	}
}

/** The statements of one read-back: the optimized lowering of its query, its root a node of the WriteIR's DAG, in the transaction
 * context, its Delta nodes reading what `deltas` gives: a CTE of the write statement it rides, over that statement's
 * RETURNING, the carrier that statement filled from it, or the empty relation (write/readback/deltas.ts DeltaHeld). A
 * read-back that rides the statement making its deltas is a part of that statement, evaluated over its snapshot, which
 * the schedule placed after every write of the state it reads (write/schedule/plan.ts placeReadBacks); any other is a
 * statement of its own pipelined after the writes in the same transaction, over its carried deltas. It may attach,
 * order, take and union like any query, so
 * its lowering is a program of statements, delivered to the host as a query's are (heading groups merged, attachments
 * stitched on their parent keys).
 *
 * Its root, a node of the write's DAG, is restated as a query of its own and admitted (check/index.ts admitQuery), the one
 * value the optimized lowering takes.
 *
 * The query is lowered by the optimized pipeline, because in every other respect a read-back is an ordinary query: it
 * fuses, deduplicates and orders as any query does. Its rewrites, duplicate-elimination placement and shapes rest on
 * the evidence of the transaction context a read-back runs in, immediate-constraint evidence only, against the
 * schema's law model. A Delta node is keyed by its relation's keys (`deltaProps`): delta.added(R) lies in R after the
 * change and delta.removed(R) in R before it, and R's immediate keys hold in both. So a read-back that joins a delta to
 * a relation on its key projects no DISTINCT, and PostgreSQL reads the relation through that key for the delta's rows
 * instead of deduplicating the whole relation. The conservative artifact keeps the conservative lowering of the same
 * read-back, over its state-comparison carriers, which is the write oracle's baseline.
 *
 * Its results are held until COMMIT succeeds, which the runtime does. Its rows are decoded only after that COMMIT, in
 * the write's one flight, so each statement delivering an attachment's bare child checks that type itself and
 * raises a breach through the installation's refusal function (`breachGuard`), which aborts the write.
 *
 * A compile lowers each distinct read-back once (`Lowered`): two ChangeSets of one role whose read-backs are one query
 * over one delta source at one numbering take the program the first lowered. What a caller reads of a read-back's
 * program is its delivery program alone (placeReadBack, the riding read-backs), never its query, plan or
 * certificates. A kept program's labels are the first lowering's: its generated names' origins, which travel in
 * diagnostics only and no statement prints (sql/naming.ts NameOrigin), and its delivered attachments' Attach nodes',
 * of which a delivery reads the name, the correlation and the judged type alone (served/read.ts servedAttach), so
 * every statement and delivery is the one a fresh lowering makes. */
const loweredOnce = (
	read: ReadBack,
	deltas: DeltasOf,
	at: ReadBackAt,
	options: ReadBackOptions
): ReadBackProgram<UnprintedSql> => {
	const alike = keptOf(options.reads, options.schema.laws).getOrInsertComputed(
		surroundings(read, deltas, at, options),
		() => []
	)
	const query = new QueryDigest(read.node)
	const found = alike.find((kept) => kept.query.equals(query, options.templates))
	if (found !== undefined) {
		return found.program
	}
	const program = loweredAfresh(read, deltas, at, options)
	alike.push({ query, program })
	return program
}

/** A read-back's delivery program, each statement's text `T`: its print, or none where it rides (UnprintedSql). */
export type ReadBackProgram<T extends StatementText> = OptimizedDeliveryProgram<
	DeclaredParamSlot,
	T
>

/**
 * Every read-back's program a compile lowered (`loweredOnce`), composed (lowerComposed): a read-back riding the write
 * statement that makes its deltas reads that statement's CTEs, which it alone binds, so it is never printed apart; one
 * placed as a statement of its own is printed where it is placed, bound under its write's transaction's scope
 * (`lowerReadBack`), which no other write's shares, so what is kept is bound under none.
 */
const kept: Lowered = new WeakMap()

/**
 * Where a read-back's lowering stands in its write's flight: where its names start (ReadBackLowering `start`), and
 * which statement admits its write's caller parameters (ReadBackAdmission).
 */
interface ReadBackAt {
	readonly start: NameSupplyStart
	readonly admission: ReadBackAdmission
}

/**
 * The delivery program of a read-back placed as a statement of its own (`loweredOnce`), printed: the first statement of
 * its write's flight admits the write's caller parameters itself, one after a statement of the write's own admits none.
 */
export const lowerReadBack = (
	read: ReadBack,
	deltas: DeltasOf,
	start: NameSupplyStart,
	admission: ReadBackAdmission,
	options: ReadBackOptions
): ReadBackProgram<EmittedSql> => {
	const program = loweredOnce(read, deltas, { start, admission }, options)
	return { ...program, statement: sentStatement(program.statement, options.binding) }
}

/**
 * The delivery program of a read-back riding the write statement that makes its deltas (`loweredOnce`), composed into
 * it and never printed apart: it reads that statement's CTEs, which that statement alone binds, and its admission,
 * a statement of the write's own, admits its write's parameters.
 */
export const lowerRidingReadBack = (
	read: ReadBack,
	deltas: DeltasOf,
	start: NameSupplyStart,
	options: ReadBackOptions
): ReadBackProgram<UnprintedSql> =>
	loweredOnce(read, deltas, { start, admission: "write" }, options)

/**
 * Each read-back's delivery program lowered, by the names it reads under and the law model its evidence comes from,
 * then by the digest of everything else its lowering reads but its query (`surroundings`), beside its query's digest
 * (QueryDigest), which tells apart the read-backs of one surroundings: the read-backs of one role's ChangeSets, which
 * read under the names their role reads under (program/schema.ts roleArtifacts, made once for each role of its login,
 * program/workload/change.ts compilingLogin) over its law model, meet here, and the programs go with the names they
 * read under.
 */
type Lowered = WeakMap<PhysicalNames, WeakMap<LawModel, Map<string, Array<Kept>>>>

/** A read-back's delivery program, kept beside its query's digest (`Lowered`). */
interface Kept {
	readonly query: QueryDigest
	readonly program: ReadBackProgram<UnprintedSql>
}

/** The programs kept for read-backs read under `reads` over `laws`, by their surroundings (`kept`). */
const keptOf = (reads: PhysicalNames, laws: LawModel): Map<string, Array<Kept>> =>
	kept.getOrInsertComputed(reads, () => new WeakMap()).getOrInsertComputed(laws, () => new Map())

/**
 * The digest of a read-back query's claimed normal form (ir/dag.ts dagDigest): every field of every node and expression
 * its root reaches but their labels, which the digest numbers by first occurrence, their source locations, which only a
 * refusal names and a refusal is never kept, an Attach's judged type and what a relation's name decides (a Delta's
 * keys, a view's), each of which its surroundings or its names hold. It is taken where the query is first compared with
 * another of its surroundings (`equals`), which holds its root till then, so a read-back no other is lowered beside
 * digests nothing; a query whose digest is refused is no other's.
 */
class QueryDigest {
	/** Its root till its digest is taken; then the digest, or its refusal. */
	#state:
		| { readonly kind: "untaken"; readonly root: RelNode }
		| { readonly kind: "taken"; readonly digest: string }
		| { readonly kind: "refused" }

	constructor(root: RelNode) {
		this.#state = { kind: "untaken", root }
	}

	/**
	 * Whether the two queries are one: both digests taken, each from the templates of the compile comparing them, and one.
	 * A kept query holds no compile's templates, which it may be compared in after its own compile is gone.
	 */
	equals(other: QueryDigest, templates: DagTemplates): boolean {
		const digest = this.#taken(templates)
		if (digest.kind !== "taken") {
			return false
		}
		const theirs = other.#taken(templates)
		return theirs.kind === "taken" && digest.digest === theirs.digest
	}

	/** The digest, taken on the first read and the root let go, or its refusal. */
	#taken(
		templates: DagTemplates
	): { readonly kind: "taken"; readonly digest: string } | { readonly kind: "refused" } {
		const state = this.#state
		if (state.kind !== "untaken") {
			return state
		}
		const digest = dagDigest(rooted([state.root]), "read-back", templates)
		const taken = digest.ok
			? { kind: "taken" as const, digest: digest.value }
			: { kind: "refused" as const }
		this.#state = taken
		return taken
	}
}

/** What a read-back's surroundings carry of a node of its query (`surroundings`): a Delta's source, an Attach's judged
 * type, the carrier a bound relation parameter's InputSet reads, or a kind. */
type Carried =
	| { readonly source: readonly [string, DeltaSide] | readonly [string, DeltaSide, DeltaRelation] }
	| { readonly judged: Delivered }
	| { readonly bound: string }
	| RelNode["kind"]

/** The delta source a Delta node of `relation`'s `side` reads, as a read-back's surroundings carry it: its relation and
 * side, and the source `deltas` gives, none where it gives none, which the node's lowering refuses (lower/conservative
 * delta). */
const deltaSource = (
	relation: string,
	side: DeltaSide,
	deltas: DeltasOf
): readonly [string, DeltaSide] | readonly [string, DeltaSide, DeltaRelation] => {
	const source = deltas(relation, side)
	return source === undefined ? [relation, side] : [relation, side, source]
}

/**
 * What decides a read-back's lowering besides its query's digest (QueryDigest), the names it reads under and its law
 * model (`Lowered`), digested: in its nodes' topological order, which is the structure the query's digest numbers
 * (ir/dag.ts topoOrder), each node's kind, the delta source each Delta node reads, its relation and side as `deltas`
 * gives it, and each Attach's judged type, which its delivered attachment carries (runtime/lower/tree.ts AttachedTree)
 * and a delivery reads (served/read.ts servedAttach); the declarations of the parameters its lowering reads
 * (`paramsRead`); where its names start and which statement admits its parameters (ReadBackAt); and the schema of the
 * refusal function a breach raises through. Its catalog's views, which its lowering reads beside its law model, are no
 * part of it: they are its law model's derived relations' evidence (laws/model/catalog.ts derivedEvidence of the
 * analysis its basis fixes, program/schema.ts baseArtifacts), so the law model its programs are kept under (`Lowered`)
 * fixes them, where each read-back digested every view's keys and containments again (metis's suite generate: 29 s of
 * its change members' CPU). Its context is the transaction's for every read-back. Two read-backs of one query have one
 * surroundings where the rest is one, and two of other kinds in that order are of two queries, told apart here with no
 * digest of either.
 */
const surroundings = (
	read: ReadBack,
	deltas: DeltasOf,
	at: ReadBackAt,
	options: ReadBackOptions
): string =>
	ownedDigest(
		"read-back-lowering",
		[
			topoOrder(rooted([read.node])).flatMap((n): ReadonlyArray<Carried> =>
				n.kind === "Delta"
					? [n.kind, { source: deltaSource(n.relation, n.side, deltas) }]
					: n.kind === "Attach"
						? [n.kind, { judged: n.judged }]
						: n.kind === "InputSet" && n.input.kind === "bound"
							? [n.kind, { bound: options.bound(n.input.param)?.carrier ?? "" }]
							: [n.kind]
			),
			paramsRead(read, at, options.params),
			at.start.relationStart,
			at.start.columnStart,
			at.admission,
			options.names.schema
		],
		everyProperty
	)

/**
 * The declarations of `params`, its ChangeSet's, that a read-back's lowering reads (`surroundings`). Where the
 * read-back admits its write's caller parameters itself (ReadBackAdmission `own`) that is every one, since its
 * admission reads each it holds no placeholder of (lower/conservative/admission.ts admissionEntry). Otherwise it is
 * each its query reads (ir/dag.ts relNode, a node's paramDeps), the only ones a placeholder's cast or a bound reads
 * (lower/conservative/context.ts scalarParam, boundParam), and the clock's stated instant where its compile declares
 * it, which every reading of the clock reads (clockReading). The rest are the ChangeSet's other members', which its
 * lowering never reads, so read-backs of one query in two ChangeSets declaring others are one lowering, where each was
 * lowered again: on metis's suite generate, 92 of the 114 read-backs lowered again over a query another had lowered
 * differed in their ChangeSets' parameters, and 39 of them are kept now, 84 of the 234 lowerings asked for where 45
 * were.
 */
const paramsRead = (
	read: ReadBack,
	at: ReadBackAt,
	params: ReadonlyArray<ParamDecl>
): ReadonlyArray<ParamDecl> => {
	if (at.admission === "own") {
		return params
	}
	const reads: ReadonlySet<ParamId> = new Set(read.node.meta.paramDeps)
	return params.filter((p) => reads.has(p.id) || p.id === clockInstant.id)
}

/** A read-back's delivery program, lowered afresh (lowerReadBack): its statement, parts and delivery, which its readers
 * read, never the rewritten query, the placement plan or the certificates the lowering made beside them. */
const loweredAfresh = (
	read: ReadBack,
	deltas: DeltasOf,
	at: ReadBackAt,
	options: ReadBackOptions
): ReadBackProgram<UnprintedSql> => {
	const admitted = unwrap(
		admitQuery(
			{ dag: rooted([read.node]), params: options.params },
			SourceLoc(`read ${read.name}`, [])
		)
	)
	/** The read-back as the optimized lowering takes it, annotated under its write's evidence (ReadBackOptions `analyses`). */
	const input = unwrap(annotatedInput(admitted, options.analyses))
	const program = unwrap(
		lowerComposed(input, {
			names: options.reads,
			/** Its conservative artifact is realized with its write, which the write oracle compares. */
			subject: {
				kind: "readBack",
				deltas,
				breach: breachGuard(options.names.schema),
				start: at.start,
				templates: options.templates,
				bound: options.bound,
				admission: at.admission
			},
			/** A read-back runs in its write's transaction and records no constraint premise. */
			catalog: evidenceCatalog(options.schema),
			context: "transaction"
		})
	)
	return {
		statement: program.statement,
		parts: program.parts,
		roots: program.roots,
		delivery: program.delivery
	}
}
