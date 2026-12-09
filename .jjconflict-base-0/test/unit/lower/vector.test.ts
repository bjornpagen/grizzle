/**
 * approximateNearest in the optimized lowering: one search per execution, never one per parent, and the refusals of
 * placements that would run it more often. A search is counted on the AST as a query ranked by the cosine distance.
 *
 * The rule, over every placement of a search a parent and its child make (the checker builds only some of them; the
 * others are hand-built DAGs the lowering must refuse on its own): a program the lowering admits computes each search
 * node once, in one statement and outside any sublink, which runs per row of the query around it; a search whose own
 * source reads the parent variable would run once per parent, and is refused; every refusal is UnsupportedOperation,
 * by the checker or by the lowering. The placements must reach both: a search the parent delivers or only its child
 * reads is admitted, and one a statement of its own would compute again (an attachment of a child over candidates, a
 * root reading it beside the child) is refused. A search in a derived relation's definition is refused, and the lowering traces the search
 * again on the DAG it lowers, refusing a score that is no longer the cosine distance. A fold the search's region reads at a
 * key set stepping through the searched Slot is computed at a key set that reads Slot as it is stored, never through the
 * search's ordered stream, and one the region's chain holds at the key set of its rows, read per driving item, is read
 * through the CTE it holds the stream in.
 *
 * Oracle: the rule as a checker over each admitted program's AST, the searches it runs counted against the DAG's
 * search nodes and none under a sublink, and over the placements whose verdict it fixes (a specification).
 *
 * Features: each placement shape paired with its outcome; a search admitted and refused by its purpose and score.
 */

import * as Result from "@bjornpagen/grizzle-text/base/result"
import { assert, nonEmpty } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Record as Rec, String as Str } from "effect"
import { catchCompileError } from "#compiler/core/canonical.ts"
import { refused, succeeded } from "#test/support/assert.ts"
import { compileTemplate, programAsts, testCompile } from "#test/support/compile.ts"
import { candidates } from "#test/support/fixtures/api/search.ts"
import {
	checked,
	checkedResult,
	type KeyedThroughTheSearch,
	keyedThroughTheSearch,
	literalScore,
	lowered,
	type NarrowedSearch,
	narrowedSearches,
	placed,
	type PlacementFeature,
	placements,
	type PlacementShape,
	searchAlsoOutside,
	searchesIn,
	searchesOf,
	searchesPerRow,
	searchUnderAttach
} from "#test/unit/lower/vector.fixtures.ts"

/** Attachments: one search per execution, never one per parent admits a placement only where one execution computes each search once, outside any per-row subquery. */
export const attachmentsOneSearchPerExecutionNeverOnePerParentAdmitsAPlacementOnlyWhereOneExecutionComputesEachSearchOnceOutsideAnyPerRowSubquery =
	property.exhaust(placements, {
		needs: {},
		situations: [
			["a search the parent delivers", "admitted"],
			["a search only the child reads", "admitted"],
			["a search the parent delivers", "refused"],
			["a search over a source that reads the parent", "refused"],
			["a search a root reads again", "refused"]
		] satisfies ReadonlyArray<Reached<PlacementFeature>>,
		check:
			(_, c: Case<PlacementFeature>) =>
			({ parent, child, again }) =>
				Effect.sync(() => {
					const perParent =
						child === "a search over a source that binds the parent" ||
						child === "a search over a source that compares the parent"
					const shapes: Array<PlacementShape> = []
					if (parent === "candidates") {
						shapes.push("a search the parent delivers")
					} else if (child === "its own candidate") {
						shapes.push("a search only the child reads")
					}
					if (perParent) {
						shapes.push("a search over a source that reads the parent")
					}
					const reached = (outcome: "admitted" | "refused") => {
						c.note(outcome)
						for (const shape of shapes) {
							c.pair(shape, outcome)
						}
					}
					const checkedPlacement = checkedResult(placed(parent, child))
					if (!checkedPlacement.ok) {
						refused(checkedPlacement, "UnsupportedOperation", `${parent}, ${child}`)
						reached("refused")
						return
					}
					const wrapped = perParent
						? searchUnderAttach(checkedPlacement.value)
						: checkedPlacement.value
					const readAgain = again && !perParent && searchesOf(wrapped) > 0
					const shaped = readAgain ? searchAlsoOutside(wrapped) : wrapped
					if (readAgain) {
						shapes.push("a search a root reads again")
					}
					const program = lowered(shaped, "query")
					if (!program.ok || perParent) {
						refused(program, "UnsupportedOperation", `${parent}, ${child}`)
						reached("refused")
						return
					}
					const asts = programAsts(program.value)
					assert.equal(
						Arr.reduce(asts, 0, (n, ast) => n + searchesIn(ast)),
						searchesOf(shaped),
						"each search computed once"
					)
					assert.equal(
						Arr.reduce(asts, 0, (n, ast) => n + searchesPerRow(ast)),
						0,
						"no search under a sublink"
					)
					reached("admitted")
				}),
		oracle: {
			kind: "specification",
			name: "an admitted program computes each search once, outside any sublink; a search reading the parent is refused"
		},
		box: "every parent with every child, the DAG's first search read by a root of its own as well or not",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/shapes/vector/index.ts",
				original:
					'\t\tif (outer.length > 0) {\n\t\t\trefuseStep("UnsupportedOperation", at, outerRefusal(outer))\n\t\t}\n\t\tconst attached = attachmentRefusal(cx.dag, node)\n\t\tif (attached !== undefined) {',
				replacement:
					'\t\tif (outer.length < 0) {\n\t\t\trefuseStep("UnsupportedOperation", at, outerRefusal(outer))\n\t\t}\n\t\tconst attached = attachmentRefusal(cx.dag, node)\n\t\tif (attached === null) {',
				why: "The optimized lowering lowers a search over a source that reads the parent, and one an attachment's statement would compute again, where it must refuse them; the placement search fails."
			},
			{
				file: "packages/engine/src/lower/shapes/attach/index.ts",
				original: "\tconst element: Expr = texts.length === 1 ? texts[0] : rowJson(texts)",
				replacement: "\tconst element: Expr = texts[0]",
				why: "A fused attachment of several fields writes text[] of its first, where its layout reads one row's JSON object of them each; the verification every lowering passes (test/support/compile.ts checkedLowering, verify/channels.ts fusedProblems) flags the column at the titled child's placements."
			}
		]
	})

/** Refusals in the lowering lowers a search only in a query, and only while it ranks by the cosine distance it traces. */
export const refusalsInTheLoweringLowersASearchOnlyInAQueryAndOnlyWhileItRanksByTheCosineDistanceItTraces =
	property.exhaust(
		finite(
			(source) =>
				[
					source.draw(element<"query" | "derivedDefinition">(["query", "derivedDefinition"])),
					source.draw(
						element<"the cosine distance" | "a literal">(["the cosine distance", "a literal"])
					)
				] as const
		),
		{
			needs: {},
			situations: ["admitted", "refused"] satisfies ReadonlyArray<Reached<"admitted" | "refused">>,
			check:
				(_, c: Case<"admitted" | "refused">) =>
				([purpose, score]) =>
					Effect.sync(() => {
						const q = checked(candidates)
						const r = lowered(score === "a literal" ? literalScore(q) : q, purpose)
						if (purpose === "query" && score === "the cosine distance") {
							assert.equal(
								Arr.reduce(programAsts(succeeded(r)), 0, (n, ast) => n + searchesIn(ast)),
								1
							)
							c.note("admitted")
						} else {
							refused(r, "UnsupportedOperation", `${purpose}, ${score}`)
							c.note("refused")
						}
					}),
			oracle: {
				kind: "specification",
				name: "a search lowers only in a query and only ranked by the cosine distance it traces"
			},
			box: "a query or a derived relation's definition, ranked by the cosine distance or by a literal",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/lower/shapes/vector/index.ts",
					original:
						"\tconst misuse = approximateMisuse(cx.dag, { derivedDefinition: facts.derivedDefinition })",
					replacement: "\tconst misuse = approximateMisuse(cx.dag, { derivedDefinition: false })",
					why: "The lowering admits a search in a derived relation's definition; the lowering-refusal search fails."
				}
			]
		}
	)

/**
 * A search whose rule's existential witness the semi-join rewrite takes out of its region (lower/optimize/existence
 * R02.semiJoin) lowers to its search: the trace of the DAG the rewrites leave passes the projection that restores the
 * region's heading, which demand narrows and constant propagation fixes (check/approximate/trace.ts toRegion), where it
 * stopped at the projection and refused a search the checker had admitted. The box is the agreement's three shrunk
 * counterexamples (vector.fixtures.ts narrowedSearches), the third's projection holding a column under its class's other
 * name and then a parameter: each compiles, its plan holds the semi-join and its search's certificate, and its
 * statement runs one search. The first's searched Slot shares nothing with the rest of its region, a lone factor
 * (lower/optimize/existence loneFactorPass), which the pass leaves as stored in a search's base, the scan its index
 * orders.
 */
export const aSearchWhoseExistentialWitnessTheSemiJoinRewriteTakesOutLowersToItsSearch =
	property.exhaust(
		finite((source) =>
			source.draw(element<NarrowedSearch>(nonEmpty(Rec.keys(narrowedSearches), "a shape")))
		),
		{
			needs: {},
			situations: [],
			check: () => (shape: NarrowedSearch) =>
				Effect.sync(() => {
					const template = succeeded(
						Result.flatMap(
							catchCompileError(() => narrowedSearches[shape]()),
							(q) => compileTemplate(q, undefined, testCompile)
						),
						`${shape}: compiles`
					)
					const rules = Arr.map(template.certificates, (c) => c.rule)
					assert.ok(Arr.contains(rules, "R02.semiJoin"), `${shape}: an existence test`)
					assert.ok(
						Arr.some(rules, Str.startsWith("approximateNearest.")),
						`${shape}: its search's certificate`
					)
					assert.equal(
						Arr.reduce(programAsts(template.run), 0, (n, ast) => n + searchesIn(ast)),
						1
					)
				}),
			oracle: {
				kind: "specification",
				name: "a search the checker admits lowers to one search on the DAG the rewrites leave"
			},
			box: "the agreement's three shrunk searches whose existential witness the semi-join rewrite takes out: an interior stage equated to the item, a second Slot match beside a tag equated to the first Slot's item, and an item pinned by its key beside an interior stage equated to its fixed n",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/check/approximate/trace.ts",
					original: '\t\t\tcase "ProjectSet":\n\t\t\t\tnode = node.input\n\t\t\t\tbreak\n',
					replacement: '\t\t\tcase "ProjectSet":\n\t\t\t\treturn Result.err(node.kind)\n',
					why: "The trace stops at the semi-join rewrite's restoring projection, as before: every kept search, admitted by the checker, is refused by the lowering (UnsupportedOperation, the ranked vector from a projection)."
				},
				{
					file: "packages/engine/src/lower/optimize/existence/index.ts",
					original: "\t\t\t\t\tif (searchedOf(dag.dag).has(cell.id)) {\n",
					replacement: "\t\t\t\t\tif (false && searchedOf(dag.dag).has(cell.id)) {\n",
					why: "The lone-factor pass reads the first search's Slot apart, a region of its own between the search's region and the stored relation: the lowering's trace finds no stored scan an index orders and refuses the search the checker admitted (UnsupportedOperation)."
				}
			]
		}
	)

/**
 * A fold a search's region reads at a key set that steps through the searched Slot (vector.fixtures.ts
 * keyedThroughTheSearch) is computed at a key set that reads Slot as it is stored: the key set is a WITH entry of the
 * statement, lowered in the statement's own scope (lower/shapes/index.ts atStatementRoot), where the scope that first
 * reads the fold reads Slot through the search's ordered stream, which the key set would read again, spliced into the
 * WITH a second time, a second search whose candidates are not the region's. Where items matched for their existence
 * alone drive the region, its chain read per item reads the fold at the key set of its own Slot rows, held as one CTE of
 * the region's query, the stream among them, which the search's read carries its distance out of, and two folds at the
 * key sets of two of its columns, each step's rows a CTE reading the one before, each of which carries it on. The box is
 * the fold read in place, the fold shared as the statement's CTE, the fold under the driven region and two folds under
 * it: each compiles, its lowering audited, and its statement runs one search.
 */
export const aKeySetSteppingThroughTheSearchedSlotReadsSlotAsItIsStored = property.exhaust(
	finite((source) =>
		source.draw(
			element<KeyedThroughTheSearch>(nonEmpty(Rec.keys(keyedThroughTheSearch), "a shape"))
		)
	),
	{
		needs: {},
		situations: [],
		check: () => (shape: KeyedThroughTheSearch) =>
			Effect.sync(() => {
				const template = succeeded(
					Result.flatMap(
						catchCompileError(() => keyedThroughTheSearch[shape]()),
						(q) => compileTemplate(q, undefined, testCompile)
					),
					`${shape}: compiles`
				)
				assert.equal(
					Arr.reduce(programAsts(template.run), 0, (n, ast) => n + searchesIn(ast)),
					1,
					`${shape}: one search`
				)
			}),
		oracle: {
			kind: "specification",
			name: "a key set stepping through the searched relation reads it as it is stored, and the statement runs one search"
		},
		box: "a fold over Slot keyed by its day, which only the searched Slot binds, reached from a relation parameter's items: read once in place, read twice and shared as the statement's CTE, and reached from items matched for their existence alone, which drive the region, and beside a second fold keyed by its period under that region",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/shapes/index.ts",
				original:
					"\t\t\t\t\tenv,\n\t\t\t\t\tstate.keyScope(cx.atStatementRoot(dispatch))\n\t\t\t\t)\n",
				replacement: "\t\t\t\t\tenv,\n\t\t\t\t\tstate.keyScope(cx)\n\t\t\t\t)\n",
				why: "An in-place fold's key set is lowered in the scope of the read that first defines it, which reads Slot through the search's ordered stream, so the key set reads that stream again, spliced into the WITH a second time; the in-place shape's lowering fails its audit."
			},
			{
				file: "packages/engine/src/lower/shapes/index.ts",
				original: "\t\t\t\tconst statement = cx.atStatementRoot(dispatch)\n",
				replacement: "\t\t\t\tconst statement = cx\n",
				why: "A statement's CTE and the key set it is computed at are lowered in the scope of the read that first defines them, so the shared fold's key set reads Slot through the search's ordered stream, spliced into the WITH a second time; the shared shape's lowering fails its audit."
			},
			{
				file: "packages/engine/src/lower/shapes/vector/index.ts",
				original: "\tconst scope = own === undefined ? ctes : own.scope\n",
				replacement: "\tconst scope = ctes\n",
				why: "The search's read no longer follows a reference to the CTE its region's chain holds the searched Slot's stream in, read per driving item at the key set of its rows, so it finds no fence and refuses the driven shape the checker admitted (UnsupportedOperation, the searched relation read through its ordered stream alone)."
			}
		]
	}
)
