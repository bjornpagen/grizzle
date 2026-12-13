/**
 * R02 (lower/optimize/existence): express existence as existence. An occurrence whose every variable another occurrence
 * binds contributes only existence and becomes a semi-join's right side, its constants with it, the reader's heading
 * and a fold's bound tuple unchanged; a match binding a witness of its own the reader reads is never touched, and one
 * whose own variable only its own condition reads is an uncorrelated existence test under that condition. A set
 * comparison becomes a semi- or anti-join only over a physically unique left input, its key's premises and context in
 * the certificate. An occurrence over a correlated source, or whose source another occurrence reads laterally, stays in its region. Every
 * rewritten query delivers what its original does, by the reference evaluator, on every database of the candidate
 * facts, and lowers conservatively.
 *
 * Oracle: the rule's statement as a checker over exhaustive planted spaces (a specification), the reference evaluator's
 * delivery (a second implementation); the scope search is the guard population's (rewrite/guarded.ts).
 *
 * Features: each Account occurrence under each reader, each posting source; each set comparison rewritten and kept; the
 * scoped shapes and a scoped occurrence that stayed; each reader of an occurrence's own variable.
 */

import * as Result from "@bjornpagen/grizzle-text/base/result"
import { assert, contains, defined, nonEmpty } from "@bjornpagen/testing/assert"
import { callCounting } from "@bjornpagen/testing/calls"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { assertThat, multisetOf } from "@bjornpagen/testing/matcher"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Record as Rec, String as Str } from "effect"
import { catchCompileError } from "#compiler/core/canonical.ts"
import { statedFieldName } from "#compiler/core/field-name.ts"
import type { Certificate, CertificateRule } from "#compiler/ir/certificate.ts"
import { nodesByLabel, topoOrder } from "#compiler/ir/dag.ts"
import { type Cell, conservativeMeta, type EditNode } from "#compiler/ir/rel.ts"
import { DagEditor } from "#compiler/lower/optimize/demand/editor.ts"
import type { RewriteCx } from "#compiler/lower/optimize/demand/frame.ts"
import { relationalRewrites } from "#compiler/lower/optimize/demand/phases.ts"
import { linkedColumns, restrictionKept } from "#compiler/lower/optimize/demand/restriction.ts"
import { existencePass, existencePotential } from "#compiler/lower/optimize/existence/index.ts"
import { prunePass } from "#compiler/lower/optimize/prune/index.ts"
import { succeeded } from "#test/support/assert.ts"
import { compileTemplate, testCompile } from "#test/support/compile.ts"
import { genCatalog } from "#test/support/evidence.ts"
import { callCounts } from "#test/support/kernel/calls.ts"
import { defaultGenConfig, queryCaseGen } from "#test/support/oracle/gen/case.ts"
import {
	Account as AccountRelation,
	Posting,
	Q,
	type RelationSpec
} from "#test/support/unit/lower/conservative/fixtures.ts"
import {
	caseQuery,
	deliversAlikeOn,
	ledgerCatalog,
	passContext,
	queryOf,
	rulesOf,
	runPasses
} from "#test/support/unit/lower/rewrite/support.ts"
import {
	type Account,
	accountKey,
	type Beside,
	type CarriedSource,
	carried,
	carriedShapes,
	checked,
	checkedFacts,
	driving,
	drivingFacts,
	databases,
	type Dominated,
	edgeFacts,
	type EvidenceContext,
	existenceOnlyOverCorrelated,
	type Left,
	ledgerFacts,
	matched,
	type OverlapReader,
	overlapReaders,
	type OwnRead,
	ownConditioned,
	ownTests,
	type Pinning,
	pinned,
	type PostingSource,
	type Reader,
	rewritten,
	type RegionShapeFeature,
	regionShapeSites,
	type CorrelatedReader,
	correlatedReaders,
	shapes
} from "#test/unit/lower/rewrite/existence.fixtures.ts"
import { reachEdits } from "#test/unit/lower/rewrite/frame.fixtures.ts"
import { guardSearch, scopedStay } from "#test/unit/lower/rewrite/guarded.ts"

/** An existence-only match becomes a semi-join an occurrence binding nothing of its own becomes a semi-join, its constants with it, the reader's heading and bound tuple kept. */
export const anExistenceOnlyMatchBecomesASemiJoinAnOccurrenceBindingNothingOfItsOwnBecomesASemiJoinItsConstantsWithItTheReadersHeadingAndBoundTupleKept =
	property.exhaust(finite(shapes), {
		needs: {},
		situations: [
			"postings from a scan",
			"postings from its own rule",
			"existence only under a projection",
			"existence only under a projection, shared variable outside the heading",
			"existence only under a root, shared variable outside the heading",
			"existence only under a fold",
			"with a constant under a projection",
			"with a constant under a projection, shared variable outside the heading",
			"with a constant under a root, shared variable outside the heading",
			"with a constant under a fold"
		] satisfies ReadonlyArray<
			Reached<`${Account} under a ${Reader}` | `postings from ${PostingSource}`>
		>,
		check:
			(_, c: Case<`${Account} under a ${Reader}` | `postings from ${PostingSource}`>) =>
			([account, reader, posting]) =>
				Effect.sync(() => {
					c.note(`${account} under a ${reader}`)
					c.note(`postings from ${posting}`)
					const { dag, group } = matched(account, reader, posting)
					const ran = rewritten(dag, [prunePass, existencePass], ledgerFacts)
					rewritten(dag, [relationalRewrites], ledgerFacts)
					contains(rulesOf(ran.certificates), "R02.semiJoin")
					for (const g of group) {
						const after = nodesByLabel(ran.query.dag).get(g.id)
						assert.deepEqual(after?.kind === "Group" ? after.bound.columns : [], [
							statedFieldName("id"),
							statedFieldName("acct"),
							statedFieldName("amount")
						])
					}
				}),
		oracle: {
			kind: "specification",
			name: "an existence-only occurrence becomes a semi-join, the bound tuple unchanged; the reference's delivery on every database"
		},
		box: "each Account occurrence, existence only or with a constant, under each reader, over postings scanned or from a rule of their own",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/optimize/existence/index.ts",
				original:
					"\t\t\tcolumnReads(o.constants.map((c) => c.expr)).length === 0 &&\n\t\t\t!DagEditor.correlated(o.source) &&\n",
				replacement:
					"\t\t\to.constants.length === 0 &&\n\t\t\t!DagEditor.correlated(o.source) &&\n",
				why: "An occurrence with any constant, a literal among them, is left a match; the existence-semi-join search fails."
			}
		]
	})

/**
 * The only occurrence relating a column of another to the rest of its region stays in the region, a join edge at that
 * column (existence/index.ts shapedExistence, demand/restriction.ts): an edge s → p, the carrier p → c, the carried
 * c → s or c → x, a loop at c beside them or none. The carrier binds only what the others bind, an existence-only
 * occurrence by R02's own reading, and where the carried edge shares s with the first its removal leaves the region
 * connected, so R02 once made it an EXISTS and read the carried source at every c, as metis's sitting read each item's
 * attempts in force over its test's every member, the member that carries the item to its place an EXISTS above. The
 * loop at c binds only the carried source's column, relates nothing to it, and is an existence test still. Every
 * rewritten query keeps the restriction reaching each occurrence's read and delivers what its original does.
 */
export const theOnlyOccurrenceRelatingAColumnOfAnotherToTheRestStaysInItsRegion = property.exhaust(
	finite(carriedShapes),
	{
		needs: {},
		situations: [
			"joined beside the carrier",
			"joined through the carrier alone",
			"with a test of the carried column alone",
			"with no other test",
			"carried from a scan",
			"carried from its own rule"
		] satisfies ReadonlyArray<Reached<Beside | Dominated | `carried from ${CarriedSource}`>>,
		check:
			(_, c: Case<Beside | Dominated | `carried from ${CarriedSource}`>) =>
			([beside, dominated, source]) =>
				Effect.sync(() => {
					c.note(beside)
					c.note(dominated)
					c.note(`carried from ${source}`)
					const shape = carried(beside, dominated, source)
					const ran = rewritten(shape.dag, [prunePass, existencePass], edgeFacts)
					/** The source each existence test R02 made reads, its certificate's first input. */
					const tested = new Set(
						Arr.flatMap(ran.certificates, (x) =>
							x.rule === "R02.semiJoin" ? Arr.take(x.inputs, 1) : []
						)
					)
					assert.ok(
						!tested.has(shape.carrier.id),
						`${beside}, ${dominated}: the carrier became an existence test`
					)
					for (const t of shape.tests) {
						assert.ok(tested.has(t.id), `${beside}: the loop at c stayed in the region`)
					}
					const restricted = (dag: typeof shape.dag) =>
						new Map(
							Arr.flatMap(topoOrder(dag), (node) =>
								node.kind === "MatchRegion" ? [...linkedColumns(node)] : []
							)
						)
					assert.ok(
						restrictionKept(restricted(shape.dag), restricted(ran.query.dag)),
						`${beside}, ${dominated}: an occurrence lost a column of its restriction`
					)
				}),
		oracle: {
			kind: "specification",
			name: "the carrier stays in its region, a loop at the carried column becomes an existence test, every occurrence keeps its restriction; the reference's delivery on every database"
		},
		box: "an edge, its carrier and the edge it carries to, joined beside the carrier or through it alone, with a loop at the carried column or none, carried from a scan or from a rule of its own",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/optimize/existence/index.ts",
				original: "boolean =>\n\trestrictionKept(\n",
				replacement: "boolean =>\n\ttrue || restrictionKept(\n",
				why: "R02 asks only that the region stay connected, as before: the carrier, whose removal leaves the edges joined at s, becomes an EXISTS, and the carried edge is read at every c."
			}
		]
	}
)

/**
 * A check of a row the region's keys single out stays an existence test, whatever restriction it relates
 * (existence/index.ts onlyFilters, demand/restriction.ts roots): a posting, the posting its account names, read at
 * that posting's key, and the named posting again at the first posting's amount. The check alone relates the named
 * posting to that amount, but the first posting binds the named posting's key, a root of the region left, and the check
 * binds no key of it, so it can only filter, one probe at its key per row, as pantry's operands check their operator's
 * placement. Held in the join, a flat fill of UnknownOperandBase read 174M buffers where the test read 66.5M.
 */
export const aCheckOfARowTheKeysSingleOutStaysAnExistenceTest = property.exhaust(
	finite((source) => source.draw(element<CarriedSource>(["a scan", "its own rule"]))),
	{
		needs: {},
		situations: ["checked beside a scan", "checked beside its own rule"] satisfies ReadonlyArray<
			Reached<`checked beside ${CarriedSource}`>
		>,
		check: (_, c: Case<`checked beside ${CarriedSource}`>) => (source) =>
			Effect.sync(() => {
				c.note(`checked beside ${source}`)
				const shape = checked(source)
				const ran = rewritten(shape.dag, [prunePass, existencePass], checkedFacts)
				assert.ok(
					Arr.some(
						ran.certificates,
						(x) => x.rule === "R02.semiJoin" && x.inputs[0] === shape.check.id
					),
					`${source}: the check of the named posting's amount stayed in the region`
				)
			}),
		oracle: {
			kind: "specification",
			name: "the check of a row the keys single out is an existence test; the reference's delivery on every database"
		},
		box: "a posting, the posting its account names, and the check of the named posting's amount, beside a scan or a rule of its own",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/optimize/existence/index.ts",
				original:
					"\t(keepsRestriction(region, leaving.existential) ||\n\t\tonlyFilters(physical, region, leaving.existential))\n",
				replacement: "\tkeepsRestriction(region, leaving.existential)\n",
				why: "R02 refuses any removal that takes a restriction, as xptrsrzy did: the check stays in the join, and a flat fill of pantry's UnknownOperandBase read 174M buffers where the test read 66.5M."
			}
		]
	}
)

/**
 * A check that binds its root's key stays a join operand (existence/index.ts onlyFilters): a posting, the account its
 * account names, and an account whose id is the posting's own. Its removal leaves the posting a root, but the check
 * binds the posting's key, so it may be the smaller side the region is read from, the postings looked up by it, as an
 * operand's Expression binds its Node's key: as an existence test a fill of pantry's ExpressionOperand read every node
 * and probed its expression, 14.62M buffers, where read first the expressions drove it in 1.73M.
 */
export const aCheckThatBindsItsRootsKeyStaysAJoinOperand = property.exhaust(
	finite((source) => source.draw(element<CarriedSource>(["a scan", "its own rule"]))),
	{
		needs: {},
		situations: ["driving a scan", "driving its own rule"] satisfies ReadonlyArray<
			Reached<`driving ${CarriedSource}`>
		>,
		check: (_, c: Case<`driving ${CarriedSource}`>) => (source) =>
			Effect.sync(() => {
				c.note(`driving ${source}`)
				const shape = driving(source)
				const ran = rewritten(shape.dag, [prunePass, existencePass], drivingFacts)
				assert.ok(
					!Arr.some(
						ran.certificates,
						(x) => x.rule === "R02.semiJoin" && x.inputs[0] === shape.check.id
					),
					`${source}: the check that binds the posting's key became an existence test`
				)
			}),
		oracle: {
			kind: "specification",
			name: "a check that binds its root's key stays a join operand; the reference's delivery on every database"
		},
		box: "a posting, the account its account names, and the account at the posting's own id, the posting read as stored or through a rule of its own",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/optimize/existence/index.ts",
				original:
					"\tconst checked = new Set(e.occurrences.flatMap((o) => o.bindings.map((b) => classOf(b.var))))\n",
				replacement: "\tconst checked = new Set<VarId>()\n",
				why: "A check whose removal leaves a root is an existence test whether or not it binds the root's key, as R02 v2 had it: pantry's ExpressionOperand fill read every node and probed its expression, 14.62M buffers where 1.73M drove it from the expressions."
			}
		]
	}
)

/** Set comparisons need a physically unique left input a keyed left input admits the rewrite, its key's premises and context in the certificate. */
export const setComparisonsNeedAPhysicallyUniqueLeftInputAKeyedLeftInputAdmitsTheRewriteItsKeysPremisesAndContextInTheCertificate =
	property.exhaust(
		finite((source) => ({
			op: source.draw(element<"Intersect" | "Difference">(["Intersect", "Difference"])),
			left: source.draw(element<Left>(["account ids", "posting accounts"])),
			evidence: source.draw(element<EvidenceContext>(["snapshot", "transaction"]))
		})),
		{
			needs: {},
			situations: [
				"Intersect rewritten",
				"Intersect kept",
				"Difference rewritten",
				"Difference kept"
			] satisfies ReadonlyArray<Reached<`${"Intersect" | "Difference"} ${"rewritten" | "kept"}`>>,
			check:
				(_, c: Case<`${"Intersect" | "Difference"} ${"rewritten" | "kept"}`>) =>
				({ op, left, evidence }) =>
					Effect.sync(() => {
						const q = new Q()
						const ids = (relation: RelationSpec, column: string) =>
							q.project(
								q.region([
									{
										source: q.base(relation, conservativeMeta),
										bind: { [column]: "id" },
										constants: {}
									}
								]),
								[["id", "id"]],
								conservativeMeta
							)
						const accounts = ids(AccountRelation, "id")
						const postings = ids(Posting, "account")
						const dag = q.build(
							left === "account ids"
								? q.setOp(op, accounts, postings)
								: q.setOp(op, postings, accounts)
						).dag
						const query = queryOf(dag, [])
						const ran = succeeded(
							runPasses(query, [existencePass], passContext({ catalog: ledgerCatalog(), evidence }))
						)
						deliversAlikeOn(databases, [Posting, AccountRelation], [], query, ran.query)
						const rule: CertificateRule = op === "Intersect" ? "R02.semiJoin" : "R02.antiJoin"
						const unique = left === "account ids"
						c.note(`${op} ${unique ? "rewritten" : "kept"}`)
						const cert = Arr.findFirst(ran.certificates, (x) => x.rule === rule)
						if (!unique) {
							assert.deepEqual(cert, Option.none())
							return
						}
						const certified = Option.getOrThrowWith(
							cert,
							() => new Error("the set comparison's certificate")
						)
						assert.deepEqual(
							Arr.flatMap(certified.premises, (p) =>
								p.kind === "constraint" ? [p.constraint] : []
							),
							[accountKey()]
						)
						assert.equal(certified.context, "immediate")
					}),
			oracle: {
				kind: "specification",
				name: "a set comparison is rewritten exactly over a physically unique left input, certified by its key"
			},
			box: "an intersection or a difference of account ids and posting accounts, either on the left, in a snapshot or a transaction",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/lower/optimize/existence/index.ts",
					original: "\t\t\t\t\t\tphysical.props(left),",
					replacement: "\t\t\t\t\t\tphysical.props(right),",
					why: "A set comparison is rewritten on the uniqueness of its right input rather than its left; the existence-set-comparison search fails."
				}
			]
		}
	)

/**
 * Scope an occurrence over a correlated source, or whose source another occurrence reads laterally, stays in its
 * region.
 *
 * Budget: 150 runs and 450 steered cases, what its suite stated before it became a property
 * (test/unit/lower/rewrite/existence.test.ts:349 at 8cad5bce, its runs and its coverage's cases).
 */
export const scopeAnOccurrenceOverACorrelatedSourceOrWhoseSourceAnotherOccurrenceReadsLaterallyStaysInItsRegion =
	guardSearch<
		| "a scoped occurrence stayed in its region"
		| "an existence-only occurrence over a correlated source"
	>(
		{
			runs: 150,
			passes: [existencePass],
			evidence: "snapshot",
			situations: [
				"an occurrence over a correlated source",
				"an occurrence whose source another occurrence reads laterally",
				"a scoped occurrence stayed in its region",
				"an existence-only occurrence over a correlated source",
				"R02.semiJoin"
			],
			aims: [["an existence-only occurrence over a correlated source", ["union"]]],
			holds: (_q, input, ran, c) => {
				if (scopedStay(input.dag, ran.query.dag) > 0) {
					c.note("a scoped occurrence stayed in its region")
				}
				if (existenceOnlyOverCorrelated(input.dag)) {
					c.note("an existence-only occurrence over a correlated source")
				}
			},
			kept: [],
			kills: [
				{
					file: "packages/engine/src/lower/optimize/existence/index.ts",
					original:
						"\t\t\t!DagEditor.correlated(o.source) &&\n\t\t\t!cx.cells.feedback.has(o.source)\n",
					replacement: "\t\t\t!cx.cells.feedback.has(o.source)\n",
					why: "An occurrence over a correlated source is moved into a semi-join; the existence-scope search fails."
				}
			]
		},
		property.explore
	)

/**
 * The existence pass works a region's existence-only occurrences out again only where an edit reached its subtree
 * (lower/optimize/existence/index.ts shapedOf): over generated queries and edits at their reached cells (a cell
 * redirected to a copy of itself, a cell emptied to a closed relation of its heading, an emptied cell restored), each
 * measure of the pass's potential at a state works out exactly the regions of the state whose node or a node of whose
 * subtree an edit set since their last, a node set back to what it was among them, and the first time each region is
 * met; the potential is a number at every state.
 *
 * Oracle: a specification, the edit after which each reached cell's node was last set, against each region's subtree
 * at its last working out.
 *
 * Budget: 120 runs and 120 steered cases, the frame-determinism suite's.
 */
export const theExistencePassWorksARegionsShapeOutAgainOnlyWhereAnEditReachedItsSubtree =
	property.explore(
		(s) => ({ query: s.draw(queryCaseGen(defaultGenConfig)), edits: s.draw(reachEdits) }),
		{
			needs: { calls: callCounting },
			budget: { floor: 30, steered: 120 },
			situations: [
				"a region an edit reached",
				"a region an edit left as it was"
			] satisfies ReadonlyArray<Reached<RegionShapeFeature>>,
			check: (_, c: Case<RegionShapeFeature>) => (drawn) =>
				Effect.gen(function* () {
					const editor = new DagEditor(caseQuery(drawn.query).dag)
					const ctx = passContext({ catalog: genCatalog(drawn.query.schema), evidence: "snapshot" })
					const certified: Array<Certificate> = []
					const cxOf = (): RewriteCx => ({
						editor,
						ctx,
						cells: editor.cellState(),
						certify: (input) => {
							certified.push(input)
						}
					})
					/**
					 * The node each cell the states reached held when last reached, the edit after which it was last set, and
					 * the edits so far: a cell an edit takes out of reach and another brings back holds the node it held.
					 */
					const seen = new Map(Arr.map(editor.topoOrder(), (k) => [k, k.current] as const))
					const setAt = new Map<Cell, number>()
					let edits = 0
					/** The edit count at which each region was last worked out. */
					const last = new Map<Cell, number>()
					const measured = Effect.gen(function* () {
						const cx = cxOf()
						const regions = Arr.filter(
							cx.cells.order,
							(cell) => cell.current.kind === "MatchRegion"
						)
						const due = Arr.filter(regions, (cell) => {
							const at = last.get(cell)
							return (
								at === undefined ||
								Arr.some([...DagEditor.subtree(cell)], (k) => (setAt.get(k) ?? 0) > at)
							)
						})
						const [value, counts] = yield* callCounts(
							Effect.sync(() => existencePotential(cx)),
							regionShapeSites
						)
						assert.ok(typeof value === "number", "the existence potential is a number")
						assert.equal(
							counts.shapedExistence,
							due.length,
							`${counts.shapedExistence} regions worked out at a state where ${due.length} of ${regions.length} were reached`
						)
						if (due.length > 0 && last.size > 0) {
							c.note("a region an edit reached")
						}
						if (Arr.some(regions, (cell) => last.has(cell) && !due.includes(cell))) {
							c.note("a region an edit left as it was")
						}
						for (const cell of due) {
							last.set(cell, edits)
						}
					})
					const emptied = new Map<Cell, EditNode>()
					yield* measured
					for (const edit of drawn.edits) {
						const order = editor.topoOrder()
						const cell = defined(order[edit.at % order.length], "a reached cell")
						edits += 1
						const back = Arr.head([...emptied])
						if (edit.kind === "restored" && back._tag === "Some") {
							const [at, node] = back.value
							emptied.delete(at)
							editor.set(at, node)
						} else if (edit.kind === "redirected to a copy") {
							editor.redirect(cell, editor.add(cell.current))
						} else {
							emptied.set(cell, cell.current)
							editor.set(cell, {
								kind: "Closed",
								closed: "_reach",
								rows: [],
								heading: cell.current.heading,
								meta: cell.current.meta,
								loc: cell.current.loc
							})
						}
						for (const k of editor.topoOrder()) {
							if (seen.get(k) !== k.current) {
								setAt.set(k, edits)
								seen.set(k, k.current)
							}
						}
						yield* measured
					}
				}),
			oracle: {
				kind: "specification",
				name: "the edit after which each reached cell's node was last set, against each region's subtree at its last working out"
			},
			kept: [],
			kills: [
				{
					file: "packages/engine/src/lower/optimize/existence/index.ts",
					original: "\tif (known?.node === region && known.at >= cx.cells.stamp(cell)) {\n",
					replacement: "\tif (known?.node === region && known.at > Number.MAX_SAFE_INTEGER) {\n",
					why: "Every measure of the potential works out every region's existence-only occurrences again, as it did at every state before regions kept them."
				}
			]
		}
	)

/**
 * A correlated source binds none of a class it reads, and reads the kept member of a class whose variable the semi-join
 * rewrite replaces (existence/index.ts unreadBindings, redirectReads): an item beside Owned, bound at one of the item's
 * variables a `where` equates to another occurrence's (existence.fixtures.ts correlatedReaders). Where another occurrence
 * binds the class without reading it, the item's match is an existence test and Owned reads that occurrence's variable,
 * where it read the item's, which the region no longer binds, so the region had no order in which Owned follows what it
 * reads (the agreement's #reordered red, seed 0x437f2318); where Owned also binds the variable it reads, that binding
 * binds none of it, so the variable is replaced by the kept member at Owned's binding too, where it stayed Owned's own,
 * read by itself (#reordered and #evidence, replayed at 2f80b28a); where Owned is the class's only other binder, there
 * is no kept member, and the item's match stays the class's one binder (#faults, seed 0xc0714ea1). Each compiles, its
 * semi-joins as the shape says.
 */
export const aCorrelatedSourceReadsTheKeptMemberOfAClassItsRewriteReplacesAndBindsNoneOfAClassItReads =
	property.exhaust(
		finite((source) =>
			source.draw(element<CorrelatedReader>(nonEmpty(Rec.keys(correlatedReaders), "a shape")))
		),
		{
			needs: {},
			situations: [],
			check: () => (shape: CorrelatedReader) =>
				Effect.sync(() => {
					const { item, build } = correlatedReaders[shape]
					const template = succeeded(
						Result.flatMap(
							catchCompileError(() => build()),
							(q) => compileTemplate(q, undefined, testCompile)
						),
						`${shape}: compiles`
					)
					assert.equal(
						Arr.some(template.certificates, (c) => c.rule === "R02.semiJoin")
							? "an existence test"
							: "a join operand",
						item,
						`${shape}: the item's match`
					)
				}),
			oracle: {
				kind: "specification",
				name: "a correlated source reads the kept member of a class the rewrite replaces, and a class with no kept member keeps its binder"
			},
			box: "an item beside Owned bound at one of its variables a where equates to another occurrence's, from either side: Slot's item, a kept member, Owned matched at it or not, or Owned's own id, none",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/lower/optimize/existence/index.ts",
					original: "\tconst redirected = redirectReads(ed, cell, rest, renamed)\n",
					replacement: "\tconst redirected = redirectReads(ed, cell, rest, new Map())\n",
					why: "No remaining source's read is redirected: Owned reads the item's owner, which the rewrite replaced by Slot's item, and the region has no order in which Owned follows what it reads (UnsupportedOperation)."
				},
				{
					file: "packages/engine/src/lower/optimize/existence/index.ts",
					original:
						"\treturn new Set(o.bindings.map((b) => classOf(b.var)).filter((c) => !read.has(c)))\n",
					replacement:
						"\treturn new Set(o.bindings.filter((b) => !reads.has(b.var.name)).map((b) => classOf(b.var)))\n",
					why: "Reads are told apart from bindings by name, so the rewrite fires with no kept member: Owned passes for a binder of the id's class it reads, the item's match becomes an existence test, and Owned is left reading itself (UnsupportedOperation)."
				},
				{
					file: "packages/engine/src/lower/optimize/existence/index.ts",
					original: "\t\tconst own = unread.some((v) => v.id === b.var.id)\n",
					replacement:
						"\t\tconst own = rest.some((x) => x.bindings.some((q) => q.var.id === b.var.id))\n",
					why: "Owned's binding of the variable it reads passes for a binder of it, as before: the item's variable stays Owned's own where the rewrite takes the item out, Owned reads itself, and the region has no order in which it follows what it reads (UnsupportedOperation); both shapes Owned binds where it reads die."
				},
				{
					file: "packages/engine/src/lower/optimize/existence/index.ts",
					original:
						"\t\toccurrences: redirected.occurrences.map((x) => ({\n\t\t\t...x,\n\t\t\tbindings: x.bindings.map((q) => ({ ...q, var: kept(q.var) }))\n\t\t})),\n",
					replacement: "\t\toccurrences: redirected.occurrences,\n",
					why: "A remaining occurrence binds the variable the rewrite replaced, where it reads the kept member: Owned's binding names a variable the region no longer declares, and the lowering finds no column of it (Defect, a column id of the heading the valid DAG names it in); both shapes Owned binds where it reads die."
				}
			]
		}
	)

/**
 * An occurrence whose own variable only conditions over it and the rest of its region read is an existence test, those
 * conditions with it (existence/index.ts shapedExistence, ownConditions): a posting beside a posting bound at its
 * amount alone, which no other occurrence binds, under a filter over that amount alone, alone or beside a condition of
 * the other's, becomes an uncorrelated semi-join, an EXISTS PostgreSQL reads once, where as a join operand under the
 * region's DISTINCT it was a product of the two (X37: serving's GiST kept case spent 2.5 min in one backend on 20,000
 * rows a side). The condition beside it stays over the region. A condition relating the amount to the other posting,
 * `m > amount`, is the semi-join's own condition, one conjunct over its two sides, an EXISTS read for each row of the
 * region until a posting meets it, where it kept the posting a join operand, the same product (RED-D2: serving's hang,
 * a range matched alone beside one it intersects). A disjunction of a condition reading the amount and one of the other
 * posting's alone, `m > 6 or amount > 4` or `m > amount or amount > 4`, is such a condition too, and so is each of two
 * of them: the test stays one semi-join, its region one rule's, which a search ranks and a take reads, the disjunction
 * one conjunct of its condition, which the lowering spells as an EXISTS for each side of it (lower/conservative/
 * semi-join/exists.ts existenceOf; test/pg/lower-shapes/own-condition.test.ts holds the bound on PostgreSQL). A reader
 * that delivers the amount keeps it a join operand: the amount is a contribution then, which no semi-join delivers.
 * Every rewritten query delivers what its original does, by the reference evaluator, on every database of the ledger's
 * facts.
 */
export const anOccurrenceWhoseOwnVariableOnlyItsConditionsReadIsAnExistenceTestTheConditionsWithIt =
	property.exhaust(
		finite((source) => ({
			own: source.draw(
				element<OwnRead>([
					"its own condition",
					"its own condition beside another",
					"a condition relating it to the rest",
					"its own condition or another",
					"a condition relating it to the rest or another",
					"two disjunctions of its own condition and another",
					"the reader"
				])
			),
			posting: source.draw(element<PostingSource>(["a scan", "its own rule"]))
		})),
		{
			needs: {},
			situations: [
				"read by its own condition",
				"read by its own condition beside another",
				"read by a condition relating it to the rest",
				"read by its own condition or another",
				"read by a condition relating it to the rest or another",
				"read by two disjunctions of its own condition and another",
				"read by the reader",
				"tested from a scan",
				"tested from its own rule"
			] satisfies ReadonlyArray<Reached<`read by ${OwnRead}` | `tested from ${PostingSource}`>>,
			check:
				(_, c: Case<`read by ${OwnRead}` | `tested from ${PostingSource}`>) =>
				({ own, posting }) =>
					Effect.sync(() => {
						c.note(`read by ${own}`)
						c.note(`tested from ${posting}`)
						const shape = ownConditioned(own, posting, "nothing")
						const ran = rewritten(shape.dag, [prunePass, existencePass], ledgerFacts)
						const tested = Arr.some(
							ran.certificates,
							(x) => x.rule === "R02.semiJoin" && x.inputs[0] === shape.tested.id
						)
						assert.equal(
							tested,
							own !== "the reader",
							`${own}: the posting matched at its amount alone ${tested ? "became" : "stayed out of"} an existence test`
						)
						if (own === "the reader") {
							return
						}
						const nodes = topoOrder(ran.query.dag)
						const expected = ownTests[own]
						const [semiJoin, ...more] = Arr.filter(nodes, (n) => n.kind === "SemiJoin")
						assert.ok(
							semiJoin?.kind === "SemiJoin" && more.length === 0,
							`${own}: the existence test is one semi-join, where it is ${more.length + (semiJoin === undefined ? 0 : 1)}`
						)
						assert.equal(semiJoin.on.length, expected.conditions, `${own}: ${expected.why}`)
						assert.ok(
							Arr.every(semiJoin.on, (x) =>
								Arr.every([semiJoin.left.id, semiJoin.right.id], (side) =>
									x.deps.nodes.includes(side)
								)
							),
							`${own}: each of the existence test's own conditions is one conjunct over its two sides`
						)
						assert.ok(
							!Arr.some(nodes, (n) => n.kind === "Union"),
							`${own}: the region stays one rule's, no union of tests`
						)
						assert.equal(
							Arr.filter(nodes, (n) => n.kind === "Filter").length,
							expected.filters,
							`${own}: ${expected.why}`
						)
					}),
			oracle: {
				kind: "specification",
				name: "an occurrence whose own variable only its own condition reads becomes an uncorrelated semi-join under that condition; one a condition relating it to the rest reads, a disjunction with a condition of the rest's alone among them, one semi-join whose own conditions those are, and no union; one the reader reads stays; the reference's delivery on every database"
			},
			box: "a posting beside a posting bound at its amount alone, the amount read by its own condition, that condition beside the other's, a condition relating it to the other, either in a disjunction with a condition of the other's alone, two such disjunctions, or the reader; the second posting scanned or from a rule of its own",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/lower/optimize/existence/index.ts",
					original: "own.has(b.var.id) || (binders.get(c) ?? 0) > (theirs.binders.get(c) ?? 0)",
					replacement: "(binders.get(c) ?? 0) > (theirs.binders.get(c) ?? 0)",
					why: "A variable only its occurrence binds is never existence, as before X37: the posting matched at its amount stays a join operand, a product under the region's DISTINCT."
				},
				{
					file: "packages/engine/src/lower/optimize/existence/index.ts",
					original: "\treturn readAbove ? [] : [{ existential: e, filters }]\n",
					replacement: "\treturn [{ existential: e, filters }]\n",
					why: "An own variable the reader delivers is taken for a witness: the semi-join drops the amount the projection reads, and the rewrite fails or delivers another set."
				},
				{
					file: "packages/engine/src/lower/optimize/existence/index.ts",
					original: ") <= groups(region, region.occurrences)\n",
					replacement:
						") === groups(region, region.occurrences) - (e.occurrences.every((o) => o.bindings.length === 0) ? 1 : 0)\n",
					why: "An occurrence alone in its group that binds variables of its own counts as disconnecting the region, as before X37: the rewrite is refused and the product stays."
				},
				{
					file: "packages/engine/src/lower/optimize/existence/index.ts",
					original: "\t\t\t} else {\n\t\t\t\tjoining.push(part)\n\t\t\t}\n",
					replacement: "\t\t\t} else {\n\t\t\t\treturn []\n\t\t\t}\n",
					why: "A condition relating an occurrence's own variable to the rest of its region refuses the rewrite, as before RED-D2: the posting compared with the other's amount stays a join operand, the product under the region's DISTINCT."
				},
				{
					file: "packages/engine/src/lower/optimize/existence/index.ts",
					original:
						"\t\t...leaving.filters.flatMap((f) => f.joining.map((part) => across.of(part)))\n",
					replacement: "",
					why: "The conditions relating the occurrence to the rest of its region are dropped where the filters lose them: the semi-join reads nothing of the region, and the rewritten query delivers each posting beside some posting, where the original delivers those another posting's amount exceeds."
				}
			]
		}
	)

/** The reads of a posting's amount ownConditioned draws behind an existence test that leaves its region first. */
type PastRead =
	| "its own condition"
	| "a condition relating it to the rest"
	| "its own condition or another"

/**
 * An occurrence's conditions are read past an existence test that left its region before it (existence/index.ts
 * restrictionsAbove, Restriction): a posting matched at its amount alone beside a posting, as above, with an account
 * named `a` matched between them, binding nothing, an uncorrelated EXISTS that leaves first, its semi-join set over the
 * region under the filter that reads the amount. That semi-join keeps the region's rows under its columns, its
 * condition one test of them against its right side's, which reads none of the posting's variables, so the posting
 * leaves past it with the filter's conditions, as it does alone (ownTests): both are existence tests and the region is
 * the first posting's alone, where read past filters alone the posting stayed a join operand behind the account's
 * test, a product under the region's DISTINCT (serving's generated workload hung on it: two Dpow occurrences beside a
 * PolyContain, whose test left first, the second Dpow's own variable read by `v14.tick0 >= p0_0 or v4.tick0 = p0_1`
 * alone). Every rewritten query delivers what its original does, by the reference evaluator, on every database of the
 * ledger's facts.
 */
export const anOccurrencesConditionsAreReadPastAnExistenceTestThatLeftItsRegionFirst =
	property.exhaust(
		finite((source) => ({
			own: source.draw(
				element<PastRead>([
					"its own condition",
					"a condition relating it to the rest",
					"its own condition or another"
				])
			),
			posting: source.draw(element<PostingSource>(["a scan", "its own rule"]))
		})),
		{
			needs: {},
			situations: [
				"read by its own condition",
				"read by a condition relating it to the rest",
				"read by its own condition or another",
				"tested from a scan",
				"tested from its own rule"
			] satisfies ReadonlyArray<Reached<`read by ${PastRead}` | `tested from ${PostingSource}`>>,
			check:
				(_, c: Case<`read by ${PastRead}` | `tested from ${PostingSource}`>) =>
				({ own, posting }) =>
					Effect.sync(() => {
						c.note(`read by ${own}`)
						c.note(`tested from ${posting}`)
						const shape = ownConditioned(own, posting, "an existence test leaving first")
						const ran = rewritten(shape.dag, [prunePass, existencePass], ledgerFacts)
						const left = Arr.filter(ran.certificates, (x) => x.rule === "R02.semiJoin")
						assert.ok(
							Arr.some(left, (x) => Arr.some(shape.ahead, (a) => x.inputs[0] === a.id)),
							`${own}: the account matched between the postings became an existence test`
						)
						assert.ok(
							Arr.some(left, (x) => x.inputs[0] === shape.tested.id),
							`${own}: the posting matched at its amount alone stayed a join operand behind the account's existence test`
						)
						const nodes = topoOrder(ran.query.dag)
						assert.ok(
							Arr.every(nodes, (n) => n.kind !== "MatchRegion" || n.occurrences.length === 1),
							`${own}: each region left matches one occurrence, the first posting's region its own`
						)
						const expected = ownTests[own]
						assertThat(
							Arr.flatMap(nodes, (n) => (n.kind === "SemiJoin" ? [n.on.length] : [])),
							multisetOf([0, expected.conditions]),
							`${own}: two semi-joins, the account's of no condition and the posting's: ${expected.why}`
						)
					}),
			oracle: {
				kind: "specification",
				name: "an occurrence read past an existence test that left its region first leaves it with its conditions, as it does alone: two semi-joins, the account's of no condition and the posting's of the conditions relating its amount to the rest, each region left one occurrence's; the reference's delivery on every database"
			},
			box: "a posting beside a posting bound at its amount alone, an account named `a` matched between them binding nothing, the amount read by its own condition, a condition relating it to the other, or its own condition in a disjunction with the other's; the second posting scanned or from a rule of its own",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/lower/optimize/existence/index.ts",
					original: "\tconst restriction = restrictionOf(above.current)\n",
					replacement:
						'\tconst restriction = above.current.kind === "Filter" ? restrictionOf(above.current) : undefined\n',
					why: "Only filters restrict the region, as before: the account's semi-join over it hides the filter that reads the amount, which its heading still carries, so the posting stays a join operand, the product under the region's DISTINCT."
				}
			]
		}
	)

/**
 * A booking matched beside a booking whose range only its own overlap reads lowers to an uncorrelated EXISTS, the
 * overlap within it (X37): written in the rule or in the query the second match reads, which R01 fuses into the rule,
 * the compiled read holds an R02 semi-join and no cross join. At main 3f4b1d38 it read `SELECT DISTINCT r2.room FROM
 * booking r2 CROSS JOIN booking r3 WHERE r3.during && r3.during`, which on serving's GiST kept case (20,000 bookings)
 * ran 4 * 10^8 pairs under DISTINCT in one backend for minutes, where the EXISTS reads the second booking until its
 * first overlap, once. That overlap of the range with itself is refused since main's ruling of 2026-12-02 (query/
 * build/self-comparison.ts selfComparison), so the second booking's own overlap is with a window parameter
 * (overlapReaders).
 */
export const aBookingBesideABookingWhoseRangeOnlyItsOwnOverlapReadsLowersToAnUncorrelatedExists =
	property.exhaust(
		finite((source) =>
			source.draw(element<OverlapReader>(nonEmpty(Rec.keys(overlapReaders), "a shape")))
		),
		{
			needs: {},
			situations: [],
			check: () => (shape: OverlapReader) =>
				Effect.sync(() => {
					const template = succeeded(
						Result.flatMap(
							catchCompileError(() => overlapReaders[shape]()),
							(q) => compileTemplate(q, undefined, testCompile)
						),
						`${shape}: compiles`
					)
					contains(rulesOf(template.certificates), "R02.semiJoin")
					const sql = template.run.statement.sql.text
					assert.ok(!Str.includes("CROSS JOIN")(sql), `${shape}: the read joins no product\n${sql}`)
					const [, tested] = Str.split("WHERE EXISTS (")(sql)
					assert.ok(
						tested !== undefined && Str.includes('"during" && ')(tested),
						`${shape}: the overlap is read within the EXISTS\n${sql}`
					)
				}),
			oracle: {
				kind: "specification",
				name: "the compiled read's statement: an R02 semi-join, an EXISTS holding the overlap, no cross join"
			},
			box: "the X37 shape: a booking beside a booking whose range only its own overlap reads, the overlap in the rule or in the query the second match reads",
			kept: [
				{
					token: ReplayToken(
						"test/unit/lower/rewrite/existence.test.ts#aBookingBesideABookingWhoseRangeOnlyItsOwnOverlapReadsLowersToAnUncorrelatedExists:-:0"
					),
					reason:
						"X37: serving's GiST kept case at main 3f4b1d38 in small, the handoff's unit repro: a booking matched beside a booking whose range only its own overlap reads, `find({ room: a.room })`, compiled to SELECT DISTINCT r2.room FROM booking r2 CROSS JOIN booking r3 WHERE r3.during && r3.during, 4 * 10^8 pairs on the case's 20,000 bookings; its overlap is with a window parameter since the range's with itself is refused (query/build/self-comparison.ts selfComparison, lanes RED-D2 and SELFCMP)",
					since: "2026-12-02"
				}
			],
			kills: [
				{
					file: "packages/engine/src/lower/optimize/existence/index.ts",
					original: "own.has(b.var.id) || (binders.get(c) ?? 0) > (theirs.binders.get(c) ?? 0)",
					replacement: "(binders.get(c) ?? 0) > (theirs.binders.get(c) ?? 0)",
					why: "A variable only its occurrence binds is never existence, as at main 3f4b1d38: the second booking stays a join operand, CROSS JOIN under DISTINCT."
				}
			]
		}
	)

/**
 * Two postings matched beside a first one and related to each other, by a condition over the amounts they alone bind
 * (beside one relating the third's to the first posting's amount, or not) or by a variable only they bind, are one
 * existence test (existence/index.ts closed): each alone is existence-only, but the test either makes on
 * leaving the region alone reads a variable that, once it has left, only the other binds, so R02 takes them out
 * together, one semi-join whose right side reads both, and the region is the first posting's alone. R02 took them out
 * one at a time: the first left, its semi-join reading the other's variable, which kept the other a join operand, the
 * first posting's rows multiplied by it under the region's DISTINCT (lane S-PUSH's token 3: serving's generated
 * workload hung on `box r2 CROSS JOIN box r3 WHERE EXISTS (SELECT 1 FROM box r5 WHERE r3.k BETWEEN r5.k AND r2.k)` under
 * LIMIT 1). Where nothing outside the two reads either's variables, their test is one EXISTS over both, never split
 * again within it: their region is all the test, and one that left it alone would leave the other behind it. Every
 * rewritten query delivers what its original does, by the reference evaluator, on every database of the checked facts.
 */
export const twoOccurrencesWhoseTestsReadEachOthersVariablesAreOneExistenceTest = property.exhaust(
	finite((source) => ({
		pinning: source.draw(
			element<Pinning>([
				"a condition over both",
				"a condition over both beside one over the rest",
				"a variable they alone bind"
			])
		),
		posting: source.draw(element<PostingSource>(["a scan", "its own rule"]))
	})),
	{
		needs: {},
		situations: [
			"pinned by a condition over both",
			"pinned by a condition over both beside one over the rest",
			"pinned by a variable they alone bind",
			"tested from a scan",
			"tested from its own rule"
		] satisfies ReadonlyArray<Reached<`pinned by ${Pinning}` | `tested from ${PostingSource}`>>,
		check:
			(_, c: Case<`pinned by ${Pinning}` | `tested from ${PostingSource}`>) =>
			({ pinning, posting }) =>
				Effect.sync(() => {
					c.note(`pinned by ${pinning}`)
					c.note(`tested from ${posting}`)
					const shape = pinned(pinning, posting)
					const ran = rewritten(shape.dag, [prunePass, existencePass], checkedFacts)
					const tests = Arr.filter(ran.certificates, (x) => x.rule === "R02.semiJoin")
					assert.ok(
						Arr.some(
							tests,
							(x) => x.inputs.includes(shape.second.id) && x.inputs.includes(shape.third.id)
						),
						`${pinning}: the two postings leave the region as one existence test`
					)
					const region = Arr.findFirst(topoOrder(ran.query.dag), (n) => n.id === shape.region.id)
					assert.ok(
						Option.isSome(region) &&
							region.value.kind === "MatchRegion" &&
							region.value.occurrences.length === 1,
						`${pinning}: the region is the first posting's alone, no product of it with either`
					)
					if (pinning !== "a condition over both beside one over the rest") {
						assert.equal(
							tests.length,
							1,
							`${pinning}: nothing outside the two reads their variables, so their test is one EXISTS over both`
						)
					}
				}),
		oracle: {
			kind: "specification",
			name: "two postings each existence-only, the test either makes alone reading the other's variable, leave as one semi-join, the region the first posting's alone, and one EXISTS over both where nothing outside them reads their variables; the reference's delivery on every database"
		},
		box: "a posting beside two postings related by a condition over the amounts they alone bind, that condition beside one relating the third's amount to the first posting's, or a variable only they bind; the third scanned or from a rule of its own",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/optimize/existence/index.ts",
				original: "\t\t.map((seed) => closed(at, seed))\n",
				replacement: "",
				why: "Each existence-only occurrence leaves alone, as before: the second posting's semi-join reads the third's variable, the third stays a join operand, and the first posting's rows are multiplied by it under the region's DISTINCT (token 3)."
			},
			{
				file: "packages/engine/src/lower/optimize/existence/index.ts",
				original: "isNonEmpty(rest) && groups(region, rest)",
				replacement: "groups(region, rest)",
				why: "A test that pins all the rest of its region leaves it: the two postings' test, the whole of the right side it already is, leaves that side again, a second semi-join where nothing outside them reads their variables."
			}
		]
	}
)
