/**
 * Share and evaluation keys from encoded templates (ir/dag-digest.ts DagDigests): one DAG's digests, each node's and
 * expression's derivation form written once as its template, beside its namings.
 *
 * - Exactness: every sub-query's digest, and the roots' together, is the digest of its normal form's table encoded
 *   whole (normalizeReach, derivationForm, digest), whichever way its enclosing nodes are read. Oracle: the table's own
 *   digest, a second implementation of the same bytes. Its DAGs call no volatile function, whose form also holds its
 *   label (test/unit/lower/shapes/share-statements pins that).
 * - Work: digesting every node of a DAG writes at most one template for each node and expression it holds, however
 *   many digests reach it, where each digest encoded its whole reach.
 * - Meaning: a digest reads what each expression computes, never how its arms are told apart (ir/expr.ts Presented): a
 *   DAG whose operators defined everywhere are formed as their operands' common type where their overload's is fixed,
 *   and the other way, is of every digest the DAG's own, a share or evaluation key's, a canonical relation's identity's
 *   (a derived relation's name) and the DAG's digest. Oracle: universal.
 *
 * Features: names followed and labelled; a DAG of every kind of node and generated DAGs.
 */

import { assert, assertVariant } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Record as Rec } from "effect"
import { maxStringLength } from "#compiler/core/canonical.ts"
import { ExprId } from "#compiler/core/ids.ts"
import {
	DagDigests,
	DagTemplates,
	derivationForm,
	type NodeForm,
	type TableOuterNames
} from "#compiler/ir/dag-digest.ts"
import {
	assembledDag,
	dagDigest,
	nodesByLabel,
	normalizeReach,
	relNode,
	topoOrder
} from "#compiler/ir/dag.ts"
import {
	builtExpr,
	type ExprSpec,
	exprClosure,
	type LiveArgs,
	mapArgs,
	ownCasesRank,
	type ScalarExpr
} from "#compiler/ir/expr.ts"
import { Fold } from "#compiler/ir/fold.ts"
import { unnarrowed } from "#compiler/ir/narrowing.ts"
import {
	type CountedOver,
	exprsOf,
	type LiveRefs,
	mapNode,
	metaSpecOf,
	type RelDag,
	type RelNode,
	type SpecRefs
} from "#compiler/ir/rel.ts"
import { refused, succeeded } from "#test/support/assert.ts"
import {
	boundCaseGen,
	type DigestFeature,
	digestCaseGen,
	tableDigest,
	tableUnits
} from "#test/support/unit/ir/dag-digest.fixtures.ts"
import { scalarTypes } from "#test/support/unit/ir/fixture.ts"

/** Every sub-query's digest from its DAG's templates is its normal form's table's digest, and each node's and expression's template is written once for all of them. */
export const everySubQuerysDigestFromItsDAGsTemplatesIsItsNormalFormsTablesDigestAndEachTemplateIsWrittenOnceForAllOfThem =
	property.explore(digestCaseGen, {
		needs: {},
		situations: [
			"followed",
			"labelled",
			"every kind of node",
			"a generated DAG"
		] satisfies ReadonlyArray<Reached<DigestFeature>>,
		check: (_, c: Case<DigestFeature>) => (k) =>
			Effect.sync(() => {
				const templates = new DagTemplates("derivation")
				const digests = new DagDigests(
					() => nodesByLabel(k.dag),
					unnarrowed,
					maxStringLength,
					templates
				)
				const nodes = topoOrder(k.dag)
				for (const node of nodes) {
					assert.equal(
						succeeded(digests.digest([node], k.domain, k.outer)),
						succeeded(tableDigest(k.dag, [node], k.domain, k.outer)),
						`the digest of ${node.id}, ${k.outer}`
					)
				}
				assert.equal(
					succeeded(digests.digest(k.dag.roots, k.domain, k.outer)),
					succeeded(tableDigest(k.dag, k.dag.roots, k.domain, k.outer)),
					"the digest of the roots together"
				)
				const exprs = new Set(exprClosure(Arr.flatMap(nodes, (node) => exprsOf(node))))
				assert.ok(
					templates.written <= nodes.length + exprs.size,
					`${nodes.length + 1} digests write ${templates.written} templates, at most one each of ${nodes.length} nodes and ${exprs.size} expressions`
				)
				const written = templates.written
				for (const node of nodes) {
					succeeded(digests.digest([node], k.domain, k.outer))
				}
				assert.equal(templates.written, written, "digesting every node again writes no template")
				c.note(k.outer)
				c.note(k.every ? "every kind of node" : "a generated DAG")
			}),
		oracle: {
			kind: "second-implementation",
			name: "the digest of the normal form's table encoded whole (normalizeReach, derivationForm, digest)"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/ir/dag-digest.ts",
				original: "\t\tthis.#nodes.set(node, template)\n",
				replacement: "",
				why: "A node's template is written again by every digest that reaches it, as every digest encoded its whole reach: the templates written pass one for each node and expression."
			},
			{
				file: "packages/engine/src/ir/dag-digest.ts",
				original: "\t\tif (at * 10 < count) {",
				replacement: "\t\tif (false) {",
				why: "Entries are written in their numbers' order, not their names' code unit order, so n#10 follows n#9: a table of more than ten nodes or expressions is another text, and its digest differs."
			},
			{
				file: "packages/engine/src/ir/dag-digest.ts",
				original:
					"\t\t\t\tnodeText: (id) => (numbering.outside(id) ? numbering.outsideName(id) : undefined),\n",
				replacement: "\t\t\t\tnodeText: () => undefined,\n",
				why: "A name of a node outside the reach is written as a number where the labelled form writes its label: an evaluation key that reads an enclosing node differs."
			}
		]
	})

/** What the meaning property reaches: a DAG of an operator it reforms, and each way enclosing nodes are read. */
type MeaningFeature = "an operator reformed" | TableOuterNames

/** A spec formed apart from its overload where it can be: an operator's fixed and common forms swapped. */
const reformedSpec = (spec: ExprSpec): ExprSpec =>
	spec.kind === "op" && spec.form === "fixed"
		? { ...spec, form: "common" }
		: spec.kind === "op" && spec.form === "common"
			? { ...spec, form: "fixed" }
			: spec

/** The DAG `dag` with each operator defined everywhere formed apart from its overload, its labels kept, and how many. */
const reformed = (dag: RelDag): { readonly dag: RelDag; readonly count: number } => {
	let count = 0
	const exprs = new Fold<ScalarExpr, ScalarExpr>(function* (e) {
		const spec = yield* mapArgs<LiveArgs, LiveArgs>(e)
		const other = reformedSpec(spec)
		count += other === spec ? 0 : 1
		return builtExpr(other, e.id)
	})
	const nodes = new Fold<RelNode, RelNode>(function* (node) {
		const spec = yield* mapNode<LiveRefs, SpecRefs>(node, {
			expr: (e) => exprs.of(e),
			var: (d) => d,
			decl: (d) => d,
			occurrence: (id) => id,
			scope: (id) => id,
			name: (id) => id,
			meta: metaSpecOf
		})
		return relNode(node.id, spec)
	})
	const rebuilt = assembledDag(Arr.map(dag.roots, (root) => nodes.of(root)))
	return { dag: rebuilt, count }
}

/** Every digest of a DAG is of what its expressions compute: its operators formed apart from their overloads move none of them. */
export const everyDigestOfADagIsOfWhatItsExpressionsComputeItsOperatorsFormedApartFromTheirOverloadsMoveNone =
	property.explore(digestCaseGen, {
		needs: {},
		situations: ["an operator reformed", "followed", "labelled"] satisfies ReadonlyArray<
			Reached<MeaningFeature>
		>,
		check: (_, c: Case<MeaningFeature>) => (k) =>
			Effect.sync(() => {
				const other = reformed(k.dag)
				const digestsOf = (dag: RelDag, form: NodeForm) =>
					new DagDigests(
						() => nodesByLabel(dag),
						unnarrowed,
						maxStringLength,
						new DagTemplates(form)
					)
				for (const form of ["derivation", "rows"] as const) {
					const own = digestsOf(k.dag, form)
					const apart = digestsOf(other.dag, form)
					for (const [node, twin] of Arr.zip(topoOrder(k.dag), topoOrder(other.dag))) {
						assert.equal(
							succeeded(apart.digest([twin], k.domain, k.outer)),
							succeeded(own.digest([node], k.domain, k.outer)),
							`the ${form} digest of ${node.id}, ${k.outer}`
						)
					}
				}
				assert.equal(
					succeeded(dagDigest(other.dag, k.domain, new DagTemplates("derivation"))),
					succeeded(dagDigest(k.dag, k.domain, new DagTemplates("derivation"))),
					"the DAG's digest"
				)
				if (other.count > 0) {
					c.note("an operator reformed")
				}
				c.note(k.outer)
			}),
		oracle: {
			kind: "universal",
			name: "a digest is a function of what the DAG's expressions compute, its operators' forms excluded"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/ir/expr.ts",
				original: 'export const exprPresentation: ReadonlyArray<"form"> = Object.freeze(["form"])',
				replacement: 'export const exprPresentation: ReadonlyArray<"form"> = Object.freeze([])',
				why: "An expression's form is part of its semantic identity: a DAG whose operators are formed apart from their overloads is of other digests, every derived relation's name moved by a form that means nothing."
			}
		]
	})

/** What the encoding property reaches: a count of every row and one of the rows a predicate holds of, in a group and in a window. */
type EncodingFeature =
	| "a group's count of every row"
	| "a group's filtered count"
	| "a window's count of every row"
	| "a window's filtered count"

/** The DAG `dag` with every count, a group's and a window's, counting the rows `true` holds of, its labels kept. */
const filtered = (dag: RelDag): RelDag => {
	let made = 0
	const predicate = (): ScalarExpr => {
		made += 1
		return builtExpr(
			{
				kind: "literal",
				value: { kind: "bool", value: true },
				args: [],
				type: scalarTypes.bool,
				nonNull: "literal"
			},
			ExprId(`predicate#${made}`)
		)
	}
	const nodes = new Fold<RelNode, RelNode>(function* (node) {
		const spec = yield* mapNode<LiveRefs, SpecRefs>(node, {
			expr: (e) => e,
			var: (d) => d,
			decl: (d) => d,
			occurrence: (id) => id,
			scope: (id) => id,
			name: (id) => id,
			meta: metaSpecOf
		})
		if (spec.kind === "Group") {
			return relNode(node.id, {
				...spec,
				aggs: Arr.map(spec.aggs, (a) =>
					a.fn === "count" ? { ...a, counted: { kind: "where", predicate: predicate() } } : a
				)
			})
		}
		if (spec.kind === "Window" && spec.fn === "count") {
			return relNode(node.id, { ...spec, counted: { kind: "where", predicate: predicate() } })
		}
		return relNode(node.id, spec)
	})
	return assembledDag(Arr.map(dag.roots, (root) => nodes.of(root)))
}

/** A count's what it counts as the encoding writes it: the field `filter`, its predicate, where it counts the rows one holds of, and none where it counts every row. */
const filterField = (
	counted: CountedOver<ExprId>
): { readonly filter: ExprId } | Readonly<Record<string, never>> =>
	counted.kind === "every" ? {} : { filter: counted.predicate }

/** Every form of a node writes a count's what it counts as the field filter, its predicate where it counts the rows one holds of and none where it counts every row, so a count's own variant moves no digest. */
export const everyFormOfANodeWritesACountsWhatItCountsAsTheFieldFilterSoACountsOwnVariantMovesNoDigest =
	property.explore(digestCaseGen, {
		needs: {},
		situations: [
			"a group's count of every row",
			"a group's filtered count",
			"a window's count of every row",
			"a window's filtered count"
		] satisfies ReadonlyArray<Reached<EncodingFeature>>,
		check: (_, c: Case<EncodingFeature>) => (k) =>
			Effect.sync(() => {
				for (const dag of [k.dag, filtered(k.dag)]) {
					const normal = succeeded(
						normalizeReach(dag, unnarrowed, dag.roots, k.outer, ownCasesRank)
					)
					for (const node of Rec.values(normal.nodes)) {
						const form = derivationForm(node)
						const read = (key: string): unknown => Reflect.get(form, key)
						assert.equal(
							Reflect.get(form, "counted"),
							undefined,
							`${node.kind} writes no field counted`
						)
						if (node.kind === "Group") {
							assert.deepEqual(
								Reflect.get(form, "aggs"),
								Arr.map(node.aggs, (a) =>
									a.fn === "count"
										? { name: a.name, op: a.op, fn: a.fn, args: a.args, ...filterField(a.counted) }
										: { name: a.name, op: a.op, fn: a.fn, args: a.args }
								),
								`the aggregates of ${node.id}`
							)
							for (const a of node.aggs) {
								if (a.fn === "count") {
									c.note(
										a.counted.kind === "every"
											? "a group's count of every row"
											: "a group's filtered count"
									)
								}
							}
						}
						if (node.kind === "Window" && node.fn === "count") {
							assert.deepEqual(
								{
									fn: read("fn"),
									args: read("args"),
									filter: read("filter")
								},
								{ fn: node.fn, args: node.args, filter: undefined, ...filterField(node.counted) },
								`the count of ${node.id}`
							)
							c.note(
								node.counted.kind === "every"
									? "a window's count of every row"
									: "a window's filtered count"
							)
						}
					}
				}
			}),
		oracle: {
			kind: "specification",
			name: "each node's derivation form, a count's what it counts written as the field filter (ir/rel.ts countedForm)"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/ir/rel.ts",
				original: '\tc.kind === "every" ? {} : { filter: c.predicate }',
				replacement: '\tc.kind === "every" ? {} : { counted: c }',
				why: "A count's what it counts is written as its own variant, the field counted, where the encoding writes the field filter: every share and evaluation key over a filtered count moves."
			},
			{
				file: "packages/engine/src/ir/rel.ts",
				original:
					"\t\t? { name: a.name, op: a.op, fn: a.fn, args: a.args, ...countedForm(a.counted) }\n\t\t: a",
				replacement: "\t\t? a\n\t\t: a",
				why: "A group's count is written as it is held, its variant counted beside its arguments: every key over a group's count moves, filtered or not."
			},
			{
				file: "packages/engine/src/ir/dag-digest.ts",
				original: "\t\treturn { ...over, ...countedForm(counted) }",
				replacement: "\t\treturn node",
				why: "A window's count is written as it is held, its variant counted: every key over a window's count moves."
			}
		]
	})

/** A key whose table's text passes its limit is refused, its length stated as a true lower bound: past the limit and no more than the text's whole length; one at its limit is digested. */
export const aKeyWhoseTablesTextPassesItsLimitIsRefusedItsLengthStatedAsATrueLowerBoundAndOneAtItsLimitIsDigested =
	property.explore(boundCaseGen, {
		needs: {},
		situations: ["refused", "at its limit"],
		check: (_, c: Case<"refused" | "at its limit">) => (k) =>
			Effect.sync(() => {
				const roots = k.dag.roots
				const length = succeeded(tableUnits(k.dag, roots, k.outer))
				/** The refusal under `limit`, its length stated past the limit and within the text's. */
				const atLeast = (limit: number): number => {
					const under = new DagDigests(
						() => nodesByLabel(k.dag),
						unnarrowed,
						limit,
						new DagTemplates("derivation")
					).digest(roots, "share", k.outer)
					const reason = refused(under, "ResourceBound").reason
					assertVariant(reason, "_tag", "ResourceBound")
					assertVariant(
						reason.bound,
						"kind",
						"stringLengthAtLeast",
						`a table of ${length} code units under a limit of ${limit}`
					)
					assert.equal(reason.bound.limit, limit, "the limit it states")
					assert.ok(
						reason.bound.atLeast > limit && reason.bound.atLeast <= length,
						`a table of ${length} code units under a limit of ${limit} states at least ${reason.bound.atLeast}`
					)
					return reason.bound.atLeast
				}
				atLeast(Math.floor(((length - 1) * k.share) / 100))
				assert.equal(
					atLeast(length - 1),
					length,
					"refused at its last piece, the text's whole length"
				)
				c.note("refused")
				succeeded(
					new DagDigests(
						() => nodesByLabel(k.dag),
						unnarrowed,
						length,
						new DagTemplates("derivation")
					).digest(roots, "share", k.outer)
				)
				c.note("at its limit")
			}),
		oracle: {
			kind: "specification",
			name: "the table's canonical text's length (normalizeReach, derivationForm, encode), the bound's limit"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/core/canonical.ts",
				original: "\tif (written > limit) {",
				replacement: "\tif (false) {",
				why: "No canonical text is ever refused for its length: the key past its limit is digested."
			},
			{
				file: "packages/engine/src/core/canonical.ts",
				original: '{ kind: "stringLengthAtLeast", limit, atLeast: written }',
				replacement: '{ kind: "stringLengthAtLeast", limit, atLeast: written + 1 }',
				why: "The refusal states one code unit more than the text holds where it is refused: at the table's last piece it passes the text's whole length, no lower bound."
			}
		]
	})
