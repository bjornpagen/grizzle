import * as Engine from "@bjornpagen/grizzle-text/base/result"
import { type Equivalence, ordered, set } from "@bjornpagen/testing/oracle"
import { Array as Arr, Formatter, Hash, Option, Record as Rec, Result } from "effect"
import type { CompileError } from "#compiler/core/errors.ts"
import { statedFieldName } from "#compiler/core/field-name.ts"
import type { NodeId } from "#compiler/core/ids.ts"
import { once } from "#compiler/core/lazy.ts"
import type { Certificate, CertificateRule } from "#compiler/ir/certificate.ts"
import type { Codebook } from "#compiler/ir/codes.ts"
import { rooted, topoOrder } from "#compiler/ir/dag.ts"
import type { EvidenceCatalog, TemplateContext } from "#compiler/ir/evidence.ts"
import { type ScalarExpr, type TypedLiteral, storedColumn } from "#compiler/ir/expr.ts"
import { makePassContext, type PassContext } from "#compiler/ir/pass.ts"
import type { LogicalQuery } from "#compiler/ir/products.ts"
import type { Heading, RelDag, RelNode } from "#compiler/ir/rel.ts"
import type { ScalarType } from "#compiler/ir/scalar.ts"
import { annotateQuery, loweringEvidence, SharedAnalyses } from "#compiler/logical/annotate.ts"
import { lowerConservative } from "#compiler/lower/conservative/index.ts"
import { conservativeInput, type ConservativeProgram } from "#compiler/lower/conservative/types.ts"
import type { Framed, FramePass } from "#compiler/lower/optimize/demand/frame.ts"
import { claimed } from "#compiler/lower/optimize/pipeline.ts"
import { succeeded } from "#test/support/assert.ts"
import { ownedFixture } from "#test/support/evidence.ts"
import { sameIdentity, type ValueIdentity } from "#test/support/kernel/identity.ts"
import { standInNames } from "#test/support/kernel/naming.ts"
import { validateDag, validatedAfter } from "#test/support/oracle/dag-validate.ts"
import type { GenConfig, QueryCase } from "#test/support/oracle/gen/case.ts"
import { canonicalFacts } from "#test/support/oracle/gen/facts.ts"
import { type GenParam, genParamDecls } from "#test/support/oracle/gen/query.ts"
import type { GenSchema } from "#test/support/oracle/gen/schema.ts"
import { nonEmptyList } from "#test/support/oracle/pick.ts"
import {
	type ExpectedStatement,
	expectedStatements
} from "#test/support/oracle/reference/deliver.ts"
import {
	Reference,
	type ReferenceInput,
	unobserved
} from "#test/support/oracle/reference/evaluate.ts"
import { noFunctions } from "#test/support/oracle/reference/functions.ts"
import {
	Declined,
	equal,
	indexIdentity,
	ReferenceUnsupported,
	type Row,
	sameMember,
	type Value,
	valueIdentity
} from "#test/support/oracle/reference/values.ts"
import {
	ledgerSchema,
	type Q,
	type RelationSpec
} from "#test/support/unit/lower/conservative/fixtures.ts"

/**
 * Shared helpers for the rewrite tests: pass contexts, running passes, and the reference comparison every rewrite is
 * held to.
 *
 * A rewrite is correct when the rewritten query delivers what the original delivers: the same statements, under the
 * same headings, with the same sets of rows. The PostgreSQL suites run the optimized lowering against the conservative
 * one; here, without a database, the brute-force reference evaluator (test/support/oracle/reference) computes both
 * deliveries on the host, by definition, sharing nothing with any lowering.
 */

/**
 * The catalog of the ledger schema the hand-built queries read (conservative/fixtures.ts), every key named as
 * ownership installs it, built where a test first reads it.
 */
export const ledgerCatalog: () => EvidenceCatalog = once(() => ownedFixture(ledgerSchema).catalog)

/** A form an operator of a generated query takes (gen/query.ts QueryConfig weights). */
export type QueryForm = keyof GenConfig["query"]["weights"]

/**
 * `config` with every level above its leaf regions drawing its operator from `forms` alone, each at its own weight: the
 * population a situation those forms make is aimed at. Every sketch it draws is a sketch of `config`, which resolves it,
 * since a form `config` leaves out stays out; a narrowing to forms `config` leaves out all draws no operator, which the
 * query generators refuse when they are built.
 */
export const narrowedTo = (
	config: GenConfig,
	forms: Arr.NonEmptyReadonlyArray<QueryForm>
): GenConfig => ({
	...config,
	query: {
		...config.query,
		weights: Rec.map(config.query.weights, (weight, form) =>
			Arr.contains(forms, form) ? weight : 0
		)
	}
})

/** A fresh pass context over a catalog, in an evidence context. */
export const passContext = (options: {
	readonly catalog: EvidenceCatalog
	readonly evidence: TemplateContext
}): PassContext =>
	makePassContext({
		evidenceContext: options.evidence,
		catalog: options.catalog
	})

export interface Ran {
	readonly query: LogicalQuery
	readonly certificates: ReadonlyArray<Certificate>
}

/**
 * Runs passes in order over one context, bare, as no compile runs them: the DAG each hands on validated
 * (validatedAfter) as it left it, its claims those its rewrites kept, the mechanics of a pass held to what it builds.
 */
export const runPasses = (
	query: LogicalQuery,
	passes: ReadonlyArray<FramePass>,
	ctx: PassContext
): Engine.Result<Ran, CompileError> => runFrom(Engine.ok(query), passes, ctx)

/** Runs passes in order from `start` over one context, the DAG each hands on validated (validatedAfter). */
const runFrom = (
	start: Engine.Result<LogicalQuery, CompileError>,
	passes: ReadonlyArray<FramePass>,
	ctx: PassContext
): Engine.Result<Ran, CompileError> => {
	let current: Engine.Result<Ran, CompileError> = Engine.map(start, (query) => ({
		query,
		certificates: []
	}))
	for (const pass of passes) {
		current = Engine.flatMap(current, (ran) =>
			Engine.map(pass.run(ran.query, ctx), (out) => {
				validatedAfter(pass.name, out.value.dag)
				return { query: out.value, certificates: [...ran.certificates, ...out.certificates] }
			})
		)
	}
	return current
}

/**
 * Runs passes in order over one context as the compile runs its pipeline (lower/optimize/pipeline.ts rewritePasses):
 * the query annotated first (annotateQuery) and validated, so every order the checker completed covers a key the
 * compile's analysis of the checked DAG proves (check/merge.ts canonicalMerges' law), and each pass through
 * pipeline.ts claimed under one analysis of the run (SharedAnalyses at the context's evidence), the DAG it hands on
 * annotated where it built a node, then validated (validatedAfter), so a reader's checked claim, an order's keys or a
 * child's card, is the one the compile's analysis states of what the pass built.
 */
export const runCompiled = (
	query: LogicalQuery,
	passes: ReadonlyArray<FramePass>,
	ctx: PassContext
): Engine.Result<Ran, CompileError> => {
	const analyses = new SharedAnalyses(
		loweringEvidence(ctx.evidenceContext, ctx.catalog),
		() => true
	)
	return runFrom(
		Engine.map(annotateQuery(query, analyses), (annotated) => {
			validatedAfter("annotateQuery", annotated.dag)
			return annotated
		}),
		Arr.map(passes, (pass) => claimed(pass, analyses)),
		ctx
	)
}

/**
 * Runs frame passes in order as their run does (demand/frame.ts sequence), each handing the next the editor it holds,
 * the DAG each hands on validated (validatedAfter): the rewrite pipeline run pass by pass (pipeline.ts rewritePasses).
 */
export const runFramed = (
	query: LogicalQuery,
	passes: ReadonlyArray<FramePass>,
	ctx: PassContext
): Engine.Result<Ran, CompileError> => {
	let current: Engine.Result<Framed, CompileError> = Engine.ok({
		query,
		held: "none" as const,
		certificates: []
	})
	for (const pass of passes) {
		current = Engine.flatMap(current, (framed) =>
			Engine.map(pass.framed(framed, ctx), (out) => {
				validatedAfter(pass.name, out.query.dag)
				return out
			})
		)
	}
	return Engine.map(current, (out) => ({ query: out.query, certificates: out.certificates }))
}

/** A built DAG as a query, its first root the query's. */
export const queryOf = (dag: RelDag, params: LogicalQuery["params"]): LogicalQuery => {
	const valid = validateDag(dag)
	return { dag: rooted(nonEmptyList(valid.roots, "the query's roots")), params }
}

/** What a query delivers by the reference: its statements in delivery order, each a set of rows. */
const delivery = (
	dag: RelDag,
	root: RelNode,
	input: ReferenceInput
): ReadonlyArray<ExpectedStatement> => expectedStatements(Reference.of(dag, input), root)

const headingNames = (s: ExpectedStatement): string =>
	Arr.join(
		Arr.map(s.heading, (c) => c.name),
		", "
	)

/**
 * Whether two cells of a column of `type` are one as the reference states them: a stated value by its identity as a
 * set's member (reference/values.ts sameMember), a float's -0 and 0 two values, as the reference delivers them, but
 * in a parent key column (`key`), which the shell stitches by its key text and which delivers no value of its own
 * (oracle/compare.ts comparedCell), by native equality (values.ts equal); and a declined term's value (values.ts
 * Declined) by its identity alone, the term as PostgreSQL computes it. A rewrite delivers the terms the original
 * delivers, whatever node computes them, so a declined cell is one only with the same term over equal values, and
 * another term, or a stated value in its place, is a difference.
 */
const sameCell = (a: Value, b: Value, type: ScalarType, key: boolean): boolean =>
	a instanceof Declined
		? b instanceof Declined && sameIdentity(a.identity, b.identity)
		: !(b instanceof Declined) && (key ? equal(a, b, type) : sameMember(a, b, type))

/**
 * A cell's identity where it decides sameCell exactly: a declined term's value by its identity, a stated value by its
 * index identity (reference/values.ts indexIdentity); none where comparison alone decides.
 */
const cellIdentity = (v: Value, type: ScalarType): ValueIdentity | undefined =>
	v instanceof Declined ? valueIdentity(v, type) : indexIdentity(v, type)

/** An identity's hash, atom by atom, so equal identities hash alike. */
const identityHash = (identity: ValueIdentity): number =>
	Arr.reduce(identity, Hash.number(identity.length), (hash, atom) =>
		Hash.combine(hash, Hash.hash(atom))
	)

/**
 * One row against another, column by column at `heading`'s types, its first `keyWidth` parent key columns (sameCell);
 * hashed on `heading` by each column's cell identity (cellIdentity), a column whose value has none hashing alike with
 * every other such value, so comparison alone decides it.
 */
const rowEquivalence = (heading: Heading, keyWidth: number): Equivalence<Row> => ({
	diff: (left, right) =>
		left.length === right.length &&
		Arr.every(heading, (c, i) => {
			const a = left[i]
			const b = right[i]
			return a !== undefined && b !== undefined && sameCell(a, b, c.type, i < keyWidth)
		})
			? Option.none()
			: Option.some(`${Formatter.format(left)} is not ${Formatter.format(right)}`),
	hash: (row) =>
		Arr.reduce(heading, Hash.number(row.length), (hash, c, i) =>
			Hash.combine(
				hash,
				Option.fromUndefinedOr(row[i]).pipe(
					Option.flatMap((value) => Option.fromUndefinedOr(cellIdentity(value, c.type))),
					Option.match({ onNone: () => 0, onSome: identityHash })
				)
			)
		),
	describe: Formatter.format
})

/** A statement in a report: its label, heading names and row count. */
const printStatement = (s: ExpectedStatement): string =>
	`${s.label} (${headingNames(s)}): ${s.rows.length} rows`

/**
 * One statement against another: the same label, the same heading names in order, and the same set of rows, cell by
 * cell as the reference states them (sameCell), neither side holding a row twice: the reference delivers each
 * statement as a set, so a repeat on either side is a difference, never folded away. Its hash is what every equal
 * statement shares: the label, the heading names, the parent key's width and the row count.
 */
const statementEquivalence: Equivalence<ExpectedStatement> = {
	diff: (left, right) => {
		if (left.label !== right.label) {
			return Option.some(`the statement ${left.label} is not ${right.label}`)
		}
		if (headingNames(left) !== headingNames(right)) {
			return Option.some(
				`${left.label}: the heading (${headingNames(left)}) is not (${headingNames(right)})`
			)
		}
		if (left.parentKeyWidth !== right.parentKeyWidth) {
			return Option.some(
				`${left.label}: a parent key of ${left.parentKeyWidth} columns is not one of ${right.parentKeyWidth}`
			)
		}
		const difference = set(rowEquivalence(left.heading, left.parentKeyWidth)).diff(
			left.rows,
			right.rows
		)
		return Option.map(difference, (found) => `${left.label}: ${found}`)
	},
	hash: (s) =>
		Hash.combine(
			Hash.combine(Hash.string(s.label), Hash.string(headingNames(s))),
			Hash.combine(Hash.number(s.parentKeyWidth), Hash.number(s.rows.length))
		),
	describe: printStatement
}

const deliveryEquivalence: Equivalence<ReadonlyArray<ExpectedStatement>> =
	ordered(statementEquivalence)

/** A delivery in a report: each statement's label, heading names and row count. */
const printDelivery = (statements: ReadonlyArray<ExpectedStatement>): string =>
	Arr.join(Arr.map(statements, printStatement), "; ")

/** Throws the difference and both deliveries unless both queries deliver alike from `input`. */
export const sameDelivery = (
	input: ReferenceInput,
	expected: LogicalQuery,
	actual: LogicalQuery
): void => {
	const want = delivery(expected.dag, expected.dag.root, input)
	const got = delivery(actual.dag, actual.dag.root, input)
	const difference = deliveryEquivalence.diff(want, got)
	if (Option.isSome(difference)) {
		throw new Error(
			`expected and actual disagree: ${difference.value}\nexpected: ${printDelivery(want)}\nactual: ${printDelivery(got)}`
		)
	}
}

export type RewriteAgreement = "agree" | "unsupported"

/**
 * What the reference delivers for `root` of `dag` from `input`, or "unsupported" where it cannot evaluate it: a form outside its
 * fragment, or a predicate over a value it declines (a cosine distance), wherever in the query the evaluation meets
 * it.
 */
const referenceDelivery = (
	dag: RelDag,
	root: RelNode,
	input: ReferenceInput
): ReadonlyArray<ExpectedStatement> | "unsupported" => {
	const evaluated = Result.try({
		try: (): ReadonlyArray<ExpectedStatement> => delivery(dag, root, input),
		catch: (thrown): unknown => thrown
	})
	if (Result.isSuccess(evaluated)) {
		return evaluated.success
	}
	if (evaluated.failure instanceof ReferenceUnsupported) {
		return "unsupported"
	}
	throw evaluated.failure
}

/**
 * Whether the rewritten query delivers what the original delivers, by the reference; "unsupported" when the
 * reference cannot evaluate either (referenceDelivery): a rewrite may move a predicate onto rows the original never
 * evaluated it on, so the reference can state the original and not the rewritten.
 */
export const agrees = (c: QueryCase, rewritten: LogicalQuery): RewriteAgreement => {
	const input: ReferenceInput = {
		schema: c.schema,
		facts: c.facts,
		params: c.query.params,
		functions: noFunctions,
		observer: unobserved
	}
	const expected = referenceDelivery(c.query.dag, c.query.dag.root, input)
	const rewrittenDelivery = referenceDelivery(rewritten.dag, rewritten.dag.root, input)
	if (expected === "unsupported" || rewrittenDelivery === "unsupported") {
		return "unsupported"
	}
	const difference = deliveryEquivalence.diff(expected, rewrittenDelivery)
	if (Option.isSome(difference)) {
		throw new Error(
			`the rewritten query delivers another result: ${difference.value}\noriginal: ${printDelivery(expected)}\nrewritten: ${printDelivery(rewrittenDelivery)}`
		)
	}
	return "agree"
}

/**
 * The conservative lowering of a rewritten query, under the codes its schema's installation holds (a roster's literal
 * lowers to its code): the rewrites produce IR every lowering accepts, and every statement passes the structural audit
 * (sql/emit.ts).
 * Physical names with a text domain stand-in per pattern, as an installation names every pattern a case reads: a
 * delivered refined value the lowering cannot prove is cast to its domain, which must have a name.
 */
export const lowerConservatively = (
	query: LogicalQuery,
	codes: Codebook
): Engine.Result<ConservativeProgram, CompileError> =>
	lowerConservative(conservativeInput(query), {
		names: standInNames("rewrite", codes),
		params: query.params,
		subject: { kind: "query" }
	})

export const lowersConservatively = (query: LogicalQuery, codes: Codebook): void => {
	succeeded(lowerConservatively(query, codes))
}

export const caseQuery = (c: QueryCase): LogicalQuery => ({
	dag: validateDag(c.query.dag),
	params: genParamDecls(c.query)
})

export const rulesOf = (certs: ReadonlyArray<Certificate>): ReadonlyArray<CertificateRule> =>
	Arr.map(certs, (c) => c.rule)

/**
 * A hand-built case's reference input: its relations, keyed by their primary keys alone, their facts, the parameter
 * values and the containments.
 */
const handInput = (
	relations: ReadonlyArray<RelationSpec>,
	facts: Readonly<Record<string, ReadonlyArray<ReadonlyArray<TypedLiteral>>>>,
	params: Readonly<Record<string, GenParam>>,
	containments: GenSchema["containments"]
): ReferenceInput => ({
	schema: {
		name: "Rewrite",
		relations: Arr.map(relations, (r) => ({
			name: r.name,
			columns: Arr.map(r.heading, (c) => ({ name: c.name, type: c.type })),
			primaryKey: Arr.map(r.primaryKey, (c) => statedFieldName(c)),
			keys: [],
			mutable: false
		})),
		closed: [],
		containments
	},
	facts: canonicalFacts(facts),
	params,
	functions: noFunctions,
	observer: unobserved
})

/** The facts of a hand-built case, by relation. */
export type HandFacts = Readonly<Record<string, ReadonlyArray<ReadonlyArray<TypedLiteral>>>>

/** Every subset of `items`, each in their order, the empty one first. */
const subsetsOf = <A>(items: ReadonlyArray<A>): ReadonlyArray<ReadonlyArray<A>> => {
	const empty: ReadonlyArray<ReadonlyArray<A>> = [[]]
	return Arr.reduce(items, empty, (subsets, item) => [
		...subsets,
		...Arr.map(subsets, (subset) => [...subset, item])
	])
}

/**
 * Every database whose relations each hold a subset of their candidate facts: the small scope a hand-built rewrite is
 * judged over. A case's candidates are the facts its rule is about (two rows agreeing on a non-key column, a fact on
 * each side of a join, a reference with no target), so every combination of them, the empty one included, is checked
 * rather than one chosen database.
 */
export const factSubsets = (candidates: HandFacts): ReadonlyArray<HandFacts> => {
	const empty: ReadonlyArray<HandFacts> = [{}]
	return Arr.reduce(Rec.toEntries(candidates), empty, (databases, [relation, facts]) =>
		Arr.flatMap(databases, (db) =>
			Arr.map(subsetsOf(facts), (chosen): HandFacts => ({ ...db, [relation]: chosen }))
		)
	)
}

/**
 * Throws sameDelivery's report unless the rewritten query delivers what the original delivers on every database of
 * `databases`, read as `relations` under `containments`.
 */
export const deliversAlikeOn = (
	databases: ReadonlyArray<HandFacts>,
	relations: ReadonlyArray<RelationSpec>,
	containments: GenSchema["containments"],
	original: LogicalQuery,
	rewritten: LogicalQuery
): void => {
	for (const facts of databases) {
		sameDelivery(handInput(relations, facts, {}, containments), original, rewritten)
	}
}

/** The nodes of a DAG of one kind. */
export const nodesOf = <K extends RelNode["kind"]>(
	dag: RelDag,
	kind: K
): ReadonlyArray<Extract<RelNode, { kind: K }>> =>
	Arr.filter(topoOrder(dag), (n): n is Extract<RelNode, { kind: K }> => n.kind === kind)

/**
 * A column reference to a node outside the reading node's inputs: an enclosing region (often a reserved id defined
 * later) or an earlier occurrence's source, read by a correlated source.
 */
export const outerCol = (q: Q, node: NodeId, name: string, type: ScalarType): ScalarExpr =>
	q.b.expr(storedColumn(node, statedFieldName(name), type))
