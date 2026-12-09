/**
 * A stored relation's upkeep and a law's judge are as large as their own definitions, whatever stands beneath them: each
 * stored derivation a definition reads, at any depth, named or a query it imports, is read as its table, by its name
 * (analysis/theory/query.ts LiveReading `stored`), which its own upkeep keeps at the same COMMIT before the reader's runs
 * (physical/ddl/rules.ts stratumOf), never as its definition spelled again in place; one spelled in place is an internal
 * compiler error (query.ts inPlace). PostgreSQL plans a statement by what it holds, so its planning is bounded by its own
 * definition's relations, never by the derivations beneath them. forward_branch_rule's upkeep (qti-pie 97d0637e) spelled
 * the queries beneath it in place, a 253 KB DELETE and a 242 KB INSERT reading qti.node 228 times, which a fresh session
 * planned in 1,875 and 1,231 ms and ran in 4.6 and 21 ms; a learner's write planned 18 to 22 s cold.
 *
 * So is the stored relation's definition where the installation states it whole, its fill, the record its table's
 * CREATE holds in the manifest and its re-check's refill: each reads the stored relation it imports, at any depth, by its
 * table, as its upkeep does (analysis/schema.ts CheckedSchema definitionRows), the definition read as the schema checked
 * it, whose nodes are its imports' forms (analysis/derived/analyze.ts DerivedRelationAnalysis `query`). Each spelled
 * every import in place, the fan to the depth's power of copies of the relations beneath: forward_branch_rule's fill
 * 354 KB and its record 2.08 MB (qti-pie pantry), a chain of six imported levels' fill 22 KB and its re-check 250 KB
 * (edullm).
 *
 * So is a role's query entry over the stack, its world view: it reads each stored relation it imports, at any depth, by
 * its table, as an upkeep does, the definition lowered as the schema checked it, whose nodes are its imports' forms
 * (analysis/derived/world.ts WorldAnalysis `query`). It spelled every import in place, the analysis's restatement of
 * its definition no import's form (ir/dag-digest.ts rowsNode): W's view over four imported levels of fan two held 331
 * nodes, reading N in place of the top, where over one named derivation it holds 17.
 *
 * Box: D, stored over the written T joined to the top of a stack of one to four levels of stored derivations, each over
 * every derivation of the level below, one or two of them, and the written N, named or imported, the top computing a
 * declared function's value beside its fields or not; Linked, live, reading the top across documents under a check; and
 * W, a role's query entry, the top's places T holds (upkeep-size.fixtures.ts).
 *
 * Oracle: specification, D's, Small's and W's definitions, the same at every depth, fan and naming, which bound their
 * statements: D's upkeep and Small's judge hold the nodes they hold over one named derivation of a top computing the
 * same, statement by statement, and call none of the top's functions, which the top's own upkeep computes, and every
 * derivation of the stack is stored and upkept; D's fill, its record and its refills hold the nodes they hold over one
 * named derivation, and its fill reads the tables its upkeep reads, T's and the top's; and W's view holds the nodes it
 * holds over one named derivation, reads those tables and calls none of the top's functions.
 *
 * And the judge's text holds its dispatch over its tags and over its parts as many times at every depth as over one
 * derivation (test/support/judge.ts judgeDispatchesOf): its passes, a stratum's upkeeps each, are one loop over their
 * bounds (physical/ddl/rules.ts passesRun), where a copy of the walk and the dispatch for each stratum made qti-pie's
 * judge 1.1 MB of PL/pgSQL, its thirteen strata thirteen copies of its tag dispatch.
 *
 * Features: each depth, each fan, each naming, and a top that computes a declared function's value or nothing.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	type Computes,
	type Naming,
	sizesOf,
	type Stack,
	stackGen,
	type Whole
} from "#test/unit/physical/upkeep-size.fixtures.ts"

/** D's statements stated whole, as a message names them: its fill's nodes, its record's and each refill's. */
const wholeText = (w: Whole): string =>
	`${w.fill} (fill), ${w.record} (record) and [${Arr.join(Arr.map(w.refills, String), ", ")}] (refills)`

type StackFeature =
	| `depth ${1 | 2 | 3 | 4}`
	| `fan ${1 | 2}`
	| `naming ${Naming}`
	| `the top computes ${Computes}`

/** D's upkeep and Small's judge hold, statement by statement, the nodes they hold over one named derivation, at every
 * depth, fan and naming, and so do D's fill, its record and its refills, and W's view. */
export const aStoredRelationsUpkeepAndALawsJudgeAreAsLargeAsTheirOwnDefinitionsWhateverStoredDerivationsStandBeneathThem =
	property.exhaust(finite(stackGen), {
		needs: {},
		situations: [
			"depth 1",
			"depth 2",
			"depth 3",
			"depth 4",
			"fan 1",
			"fan 2",
			"naming named",
			"naming imported",
			"the top computes nothing",
			"the top computes a call"
		] satisfies ReadonlyArray<Reached<StackFeature>>,
		check: (_, c: Case<StackFeature>) => (stack: Stack) =>
			Effect.sync(() => {
				c.note(`depth ${stack.depth === 1 ? 1 : stack.depth === 2 ? 2 : stack.depth === 3 ? 3 : 4}`)
				c.note(`fan ${stack.fan === 1 ? 1 : 2}`)
				c.note(`naming ${stack.naming}`)
				c.note(`the top computes ${stack.computes}`)
				const one = sizesOf({ depth: 1, fan: 1, naming: "named", computes: stack.computes })
				const at = sizesOf(stack)
				const beneath = stack.fan * (stack.depth - 1) + 1
				assert.equal(
					at.upkept,
					one.upkept + beneath - 1,
					`every one of the ${beneath} derivations beneath D is stored and upkept`
				)
				assert.deepEqual(
					at.upkeep,
					one.upkeep,
					`D's upkeep over ${stack.depth} ${stack.naming} derivations of fan ${stack.fan} holds ${Arr.join(Arr.map(at.upkeep, String), ", ")} nodes, over one ${Arr.join(Arr.map(one.upkeep, String), ", ")}: each derivation beneath it is read as its table`
				)
				assert.deepEqual(
					at.judge,
					one.judge,
					`Small's judge over ${stack.depth} ${stack.naming} derivations of fan ${stack.fan} holds ${Arr.join(Arr.map(at.judge, String), ", ")} nodes, over one ${Arr.join(Arr.map(one.judge, String), ", ")}: each derivation beneath Linked is read as its table`
				)
				assert.deepEqual(
					at.fillReads,
					at.upkeepReads,
					`D's fill over ${stack.depth} ${stack.naming} derivations of fan ${stack.fan} reads ${Arr.join(at.fillReads, ", ")}, where its upkeep reads ${Arr.join(at.upkeepReads, ", ")}: T and the top, each by its table, and no derivation beneath the top`
				)
				assert.deepEqual(
					at.whole,
					one.whole,
					`D's fill, its record and its re-check's refills over ${stack.depth} ${stack.naming} derivations of fan ${stack.fan} hold ${wholeText(at.whole)} nodes, over one ${wholeText(one.whole)}: each states D's own definition, the top read as its table`
				)
				assert.deepEqual(
					at.dispatches,
					one.dispatches,
					`the judge over ${stack.depth} ${stack.naming} derivations of fan ${stack.fan} holds ${at.dispatches.tags} loops over its tags and ${at.dispatches.parts} over its parts, over one ${one.dispatches.tags} and ${one.dispatches.parts}: its passes are one loop over their bounds, so each stratum adds none`
				)
				assert.equal(
					at.world.nodes,
					one.world.nodes,
					`W's view over ${stack.depth} ${stack.naming} derivations of fan ${stack.fan} holds ${at.world.nodes} nodes, over one ${one.world.nodes}: it states W's own definition, the top read as its table`
				)
				assert.deepEqual(
					at.world.reads,
					at.upkeepReads,
					`W's view over ${stack.depth} ${stack.naming} derivations of fan ${stack.fan} reads ${Arr.join(at.world.reads, ", ")}, where D's upkeep reads ${Arr.join(at.upkeepReads, ", ")}: T and the top, each by its table, and no derivation beneath the top`
				)
				assert.deepEqual(
					[at.calls.upkeep, at.calls.judge, at.calls.world],
					[0, 0, 0],
					"D's upkeep, Small's judge and W's view call none of the top's functions: they read the top's computed column from its table"
				)
				assert.equal(
					at.calls.top > 0,
					stack.computes === "a call",
					"the top's own upkeep computes its call, where it holds one"
				)
			}),
		oracle: {
			kind: "specification",
			name: "D's, Small's and W's definitions, the same at every depth, fan and naming, whose statements read each stored derivation beneath them as its table"
		},
		box: "D, Linked and W over a stack of one to four levels of stored derivations, each over every derivation of the level below, one or two of them, named or imported, its top computing a call or not",
		kept: [
			{
				token: ReplayToken(
					"test/unit/physical/upkeep-size.test.ts#aStoredRelationsUpkeepAndALawsJudgeAreAsLargeAsTheirOwnDefinitionsWhateverStoredDerivationsStandBeneathThem:-:3.1.1.0"
				),
				reason:
					"forward_branch_rule's shape: four levels of imported stored queries, each read by both of the level above, as qti-pie's ForwardBranchRule reads targetedBranchRuleRows, commonSectionRows and fixedBackwardRows over the queries beneath them (qti-pie 97d0637e, edullm-bd's slow-query profile): its upkeep spelled them in place, a 253 KB DELETE and a 242 KB INSERT reading qti.node 228 times, 1,875 and 1,231 ms to plan on a fresh session; here, each import read in place, D's upkeep holds 3,828 nodes where over one named derivation it holds 76 a statement, and Small's judge 251 and 3,668 where 35 and 37; and its fill, its record and its re-check's refill spelled them in place, forward_branch_rule's fill 354 KB and its record 2.08 MB: here D's fill and record held 646 nodes and its refill 665, where 32 and 51; and a role's world view over them spelled them in place too, W's view 331 nodes reading N where 17",
				since: "2026-11-26"
			},
			{
				token: ReplayToken(
					"test/unit/physical/upkeep-size.test.ts#aStoredRelationsUpkeepAndALawsJudgeAreAsLargeAsTheirOwnDefinitionsWhateverStoredDerivationsStandBeneathThem:-:1.0.1.1"
				),
				reason:
					"test/pg/derived/stored's Programmed as it stood, edullm's WalkPattern: each linked place joined back to an imported query of its document's values' compiles, which admission stores; its upkeep spelled that query in place and called compile beside the join, once per value of every document it kept, where it reads the compiles' table and calls compile never, the stored query's own upkeep calling it once per value new to its document; and a role's world view over the query spelled it in place, W's view 44 nodes calling compile three times where it reads the compiles' table in 18",
				since: "2026-11-26"
			}
		],
		kills: [
			{
				file: "packages/engine/src/analysis/schema.ts",
				original:
					"\t\treturn c !== undefined && this.#tables(c.subject.name) ? c.subject.name : undefined",
				replacement: "\t\treturn undefined",
				why: "No import is a stored relation to any reading, as before: an upkeep and the judge spell every stored derivation beneath them in place, so D's upkeep over four imported levels of fan two holds one statement of 3,828 nodes where over one named derivation it holds two of 76, and Small's judge 251 and 3,668 where 35 and 37; the property fails."
			},
			{
				file: "packages/engine/src/analysis/theory/query.ts",
				original:
					'\ts.kind === "query" && Object.keys(s.bind).length === 0 ? stored(s.query) : undefined',
				replacement: "\tundefined",
				why: "No reading reads a stored import by its name: each reads it in place, which inPlace refuses, an internal compiler error, so every imported stack fails to compile."
			},
			{
				file: "packages/engine/src/analysis/theory/query.ts",
				original: "\t\tconst stored = storedSource(source, this.env.live.stored)",
				replacement: "\t\tconst stored = undefined",
				why: "A law's arms read a stored import's definition in place (Flattener), which inPlace refuses, an internal compiler error, so Small fails to compile over every imported stack."
			},
			{
				file: "packages/engine/src/analysis/schema.ts",
				original: "\t\t\tforms: formsOf(this.#stored().filter((c) => imported.has(c.digest)))",
				replacement: "\t\t\tforms: noForms",
				why: "No statement of a definition stated whole reads a stored import by its table, as before: D's fill and record over four imported levels of fan two hold 646 nodes and its refill 665, reading N in place of the top, where over one named derivation they hold 32 and 51; the property fails."
			},
			{
				file: "packages/engine/src/analysis/schema.ts",
				original: "\t\t\tforms: formsOf(this.#stored().filter((c) => imported.has(c.digest)))",
				replacement: "\t\t\tforms: this.#storedForms()",
				why: "Every stored form is read by its table, the definition's own among them: D's fill reads D's own table, 10 nodes, which nothing filled before it; the property fails."
			},
			{
				file: "packages/engine/src/analysis/derived/analyze.ts",
				original: "\t\tquery: checked,\n",
				replacement: "\t\tquery: { ...checked, dag: analyzed.dag },\n",
				why: "The fill reads its definition as the analysis restated it, each node under the cardinality and evidence context it claims, which a form's rows form keeps (ir/dag-digest.ts rowsNode): no node is its import's form, so the fill, the record and the refill spell every import in place, 646 and 665 nodes; the property fails."
			},
			{
				file: "packages/engine/src/analysis/derived/world.ts",
				original: "\t\tquery: worldQuery(checked),\n",
				replacement: "\t\tquery: worldQuery({ ...checked, dag: analyzed.dag }),\n",
				why: "A world view reads its definition as the analysis restated it, as before: no node is its import's form (ir/dag-digest.ts rowsNode), so W's view over four imported levels of fan two spells every import in place, 331 nodes reading N, where over one named derivation it holds 17; the property fails."
			}
		]
	})
