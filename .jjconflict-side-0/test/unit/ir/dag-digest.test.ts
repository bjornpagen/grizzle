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

import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import { assert, assertVariant } from "@bjornpagen/testing/assert"
import { word } from "@bjornpagen/testing/dictionary"
import { type Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Record as Rec } from "effect"
import { maxStringLength } from "#compiler/core/canonical.ts"
import { statedFieldName } from "#compiler/core/field-name.ts"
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
	type CallValueOver,
	conservativeMeta,
	type CountedOver,
	exprsOf,
	type LiveRefs,
	mapNode,
	metaSpecOf,
	type NodeOf,
	type RelDag,
	type RelNode,
	type SpecRefs
} from "#compiler/ir/rel.ts"
import { decodeWith } from "#compiler/ir/shape.ts"
import { refused, succeeded } from "#test/support/assert.ts"
import { toTable } from "#test/support/dag.ts"
import { dagTableShape } from "#test/support/oracle/dag-validate.ts"
import {
	boundCaseGen,
	type DigestFeature,
	digestCaseGen,
	tableDigest,
	tableUnits
} from "#test/support/unit/ir/dag-digest.fixtures.ts"
import { scalarTypes } from "#test/support/unit/ir/fixture.ts"
import { Q, T } from "#test/support/unit/lower/conservative/fixtures.ts"
import { type CallKind, callKinds } from "#test/unit/ir/dag-digest.dictionary.ts"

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

/** The function a form writes for a call of `kind` (calledDag), apart from its arguments: its kind, an arm's handle, a split's kind and separator. */
const calledForm = (kind: CallKind): object => {
	switch (kind) {
		case "series":
			return { kind }
		case "arm":
			return { kind, handle: "shown" }
		case "pieces":
		case "splitLast":
			return { kind: "split", split: { kind, separator: "," } }
		case "tokens":
		case "rest":
		case "decodedPath":
		case "resolvedWithin":
		case "srcset":
		case "srcsetTrail":
			return { kind: "split", split: { kind } }
	}
}

/**
 * A DAG of one call of `kind` (CallKind), each of its values a parameter named as its argument is, and the names, in
 * order, the encoding passes its values by: a series' low and high ends, an arm's value, a split's text, a rest's text
 * and prefix, and a target within a base's base and reference.
 */
const calledDag = (
	kind: CallKind
): { readonly dag: RelDag; readonly names: ReadonlyArray<string> } => {
	const q = new Q()
	const value = (name: string): CallValueOver<ScalarExpr> => ({
		expr: q.param(name, T.text, "compare"),
		type: T.text
	})
	const called = ((): NodeOf<"Call">["function"] => {
		switch (kind) {
			case "series":
				return { kind, low: value("low"), high: value("high") }
			case "arm":
				return { kind, handle: "shown", value: value("value") }
			case "pieces":
			case "splitLast":
				return { kind: "split", split: { kind, separator: ",", text: value("text") } }
			case "tokens":
			case "decodedPath":
			case "srcset":
			case "srcsetTrail":
				return { kind: "split", split: { kind, text: value("text") } }
			case "rest":
				return { kind: "split", split: { kind, text: value("text"), prefix: value("prefix") } }
			case "resolvedWithin":
				return {
					kind: "split",
					split: { kind, base: value("base"), reference: value("reference") }
				}
		}
	})()
	const root = q.node({
		kind: "Call",
		function: called,
		heading: [{ name: statedFieldName("x"), type: T.text }],
		loc: undefined,
		meta: conservativeMeta
	})
	const names: ReadonlyArray<string> =
		kind === "series"
			? ["low", "high"]
			: kind === "arm"
				? ["value"]
				: kind === "rest"
					? ["text", "prefix"]
					: kind === "resolvedWithin"
						? ["base", "reference"]
						: ["text"]
	return { dag: q.build(root).dag, names }
}

/** Every form of a node writes a call's function apart from its arguments and its arguments by their names, in the order a call passes them, so a function's own arguments move no digest. */
export const everyFormOfANodeWritesACallsFunctionApartFromItsArgumentsAndItsArgumentsByNameSoAFunctionsOwnArgumentsMoveNoDigest =
	property.exhaust(finite(word(callKinds)), {
		box: "a series, an arm and each split, each value a parameter named as its argument is",
		needs: {},
		situations: callKinds satisfies ReadonlyArray<Reached<CallKind>>,
		check: (_, c: Case<CallKind>) => (kind) =>
			Effect.sync(() => {
				const { dag, names } = calledDag(kind)
				const normal = succeeded(
					normalizeReach(dag, unnarrowed, dag.roots, "followed", ownCasesRank)
				)
				for (const node of Rec.values(normal.nodes)) {
					if (node.kind !== "Call") {
						continue
					}
					const form = derivationForm(node)
					assert.deepEqual(
						Reflect.get(form, "function") satisfies unknown,
						calledForm(kind),
						`the function of a ${kind}`
					)
					/** The expression of the parameter named `name`, as the table numbers it. */
					const param = (name: string): string =>
						defined(
							Arr.findFirst(
								Rec.toEntries(normal.exprs),
								([, e]) => e.kind === "param" && e.param === name
							).pipe(
								Option.map(([id]) => id),
								Option.getOrUndefined
							),
							`the parameter ${name}`
						)
					assert.deepEqual(
						Reflect.get(form, "args") satisfies unknown,
						Arr.map(names, (name) => ({ kind: "value", name, expr: param(name), type: T.text })),
						`the arguments of a ${kind}`
					)
					c.note(kind)
				}
			}),
		oracle: {
			kind: "specification",
			name: "each call's derivation form, its function apart from its arguments and its arguments by name in the order a call passes them (ir/rel.ts calledForm, callArgs)"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/ir/rel.ts",
				original: "\t\t\t\t\treturn [named(text, split.text), named(prefix, split.prefix)]",
				replacement: "\t\t\t\t\treturn [named(prefix, split.text), named(text, split.prefix)]",
				why: "A rest's text is written under the name prefix and its prefix under text: every key over a rest moves, and a key of one rest is another's of its arguments swapped."
			},
			{
				file: "packages/engine/src/ir/rel.ts",
				original: "\t\t\treturn { kind: called.kind }\n",
				replacement: "\t\t\treturn called\n",
				why: "A series' function is written with its ends inside it, beside its arguments: every key over a series moves."
			},
			{
				file: "packages/engine/src/ir/dag-digest.ts",
				original:
					"\t\treturn { ...node, function: calledForm(node.function), args: callArgs(node.function) }",
				replacement: "\t\treturn node",
				why: "A call is written as it is held, its arguments inside its function and no list of them: every key over a call moves."
			}
		]
	})

/** A call of grizzle's own functions is refused by the table's shape where it holds another argument than its kind's or lacks one of its kind's: no malformed call is a table. */
export const aCallOfGrizzlesOwnFunctionsHoldingAnotherArgumentThanItsKindsOrLackingOneIsRefusedByTheTablesShape =
	property.exhaust(finite(word(callKinds)), {
		box: "a series, an arm and each split, each its table's call missing its first value and holding one more",
		needs: {},
		situations: callKinds satisfies ReadonlyArray<Reached<CallKind>>,
		check: (_, c: Case<CallKind>) => (kind) =>
			Effect.sync(() => {
				const { dag, names } = calledDag(kind)
				const table = succeeded(toTable(dag))
				assert.ok(decodeWith(dagTableShape, table, "relational DAG").ok, `the table of a ${kind}`)
				const [first] = names
				const reshaped = (edit: (args: Readonly<Record<string, unknown>>) => object): unknown => ({
					...table,
					nodes: Rec.map(table.nodes, (node) => {
						if (node.kind !== "Call") {
							return node
						}
						const called: Readonly<Record<string, unknown>> = { ...node.function }
						const split = Reflect.get(called, "split")
						return {
							...node,
							function:
								node.function.kind === "split" && typeof split === "object" && split !== null
									? { ...called, split: edit({ ...split }) }
									: edit(called)
						}
					})
				})
				for (const malformed of [
					reshaped((held) => Rec.remove(held, defined(first, "a call's first value"))),
					reshaped((held) => ({ ...held, extra: held[defined(first, "a call's first value")] })),
					reshaped((held) => ({ ...held, args: [] }))
				]) {
					assert.ok(
						!decodeWith(dagTableShape, malformed, "relational DAG").ok,
						`a malformed ${kind}`
					)
				}
				c.note(kind)
			}),
		oracle: {
			kind: "specification",
			name: "the table's shape (test/support/oracle/dag-validate.ts dagTableShape): each call of its kind's values, every one and none other"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/ir/shape.ts",
				original:
					"\t\tcheckStructKeys(parts, value, path, skip)\n\t\treturn yield* read(value, path, skip)",
				replacement: "\t\treturn yield* read(value, path, skip)",
				why: "A case of a tagged union admits a property its arm has none of: a call holding one more value, or the list of arguments its function holds none of, is a table."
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
