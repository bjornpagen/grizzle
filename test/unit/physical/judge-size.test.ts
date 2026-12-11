/**
 * A probed rule's statement is the size of the definitions it reads, not of their unfolding (analysis/theory/query.ts
 * gainedOfDefinition, Flattener `kept`): a definition of several rules, or of one rule that joins and that a rule reads
 * more than once, stays one match of the arm, its gained facts computed once in the statement and read as each of its
 * occurrences' facts, every occurrence reading its arm's other matches where they stand at the keys those facts fix.
 * Flattened, each level of a chain of such definitions was inlined into the arm, its `uses^depth` occurrences of Node
 * each reading every other again, `uses^depth (uses^depth - 1)` reads (702 for three levels of three reads, where 60);
 * a probe keyed by the written rows reads at least `uses^depth - 1`, the walk a fact holds (judge-size.fixtures.ts
 * chainReadsOf). The whole rule's `uses` reads are reads of the written unit's every row, which probes never make
 * (analysis/theory/unit.ts: whole only over one sealed unit). The rule's check over every row, the migration's full
 * violation query, is held to the definitions' own size over both boxes (edullm IMPL-TESTS on 5447: the assembled
 * catalog's largest statement 1.2 MB, 3798 SELECTs and 1186 reads of qti.node, planned in 12.4 GB).
 *
 * Oracle: a specification, read off the chain: each level's gained facts once, each occurrence's others where they stand.
 *
 * Features: a definition read once, twice and three times; a chain three deep.
 */

import { type Reached as ReachedOf } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	chainGen,
	checkedOverEveryRow,
	type ContainmentReached,
	containmentGen,
	type EveryRowReached,
	type FoldedReached,
	foldedGen,
	type NestedReached,
	nestedGen,
	everyRowGen,
	judged,
	judgedContainment,
	judgedFolded,
	judgedNested,
	judgedUnions,
	type Reached,
	readsDeltasAsArrays,
	type UnionReached,
	unionsGen
} from "#test/support/unit/physical/judge-size.fixtures.ts"

/**
 * A probed rule's statement over a chain of definitions reads each level's gained facts once and each occurrence's
 * other matches where they stand, `uses (uses^depth - 1)` reads of Node at most, however the unfolding multiplies them.
 */
export const aProbedRulesStatementOverAChainOfDefinitionsReadsEachLevelsGainedFactsOnce =
	property.exhaust(finite(chainGen), {
		needs: {},
		situations: [
			"a definition read once",
			"a definition read twice",
			"a definition read three times",
			"a chain three deep"
		] satisfies ReadonlyArray<ReachedOf<Reached>>,
		check: (_, c: Case<Reached>) => (chain) => Effect.sync(() => judged(chain, c.note)),
		oracle: {
			kind: "specification",
			name: "the chain: each level's gained facts once, each occurrence's other matches where they stand"
		},
		box: "every chain of one to three queries over Node, each reading the one below one to three times, under a probed rule's check",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/theory/query.ts",
				original:
					"\tinlined.arms.length > 1 || (reads > 1 && inlined.arms[0].matches.length > 1)\n",
				replacement: "\tinlined.arms.length > 1\n",
				why: "A definition of one rule is inlined at every read, as before: each level's matches are spelled again in the level above, the arm holds uses^depth occurrences of Node, each reading every other, and a chain two deep of two reads a level reads Node 12 times, past its 6; the property fails."
			},
			{
				file: "packages/engine/src/analysis/theory/query.ts",
				original: "\t\t\t\t\t\tread: fields.every((f) => gained.fields.includes(f))\n",
				replacement: "\t\t\t\t\t\tread: fields.length < 0\n",
				why: "An occurrence reads its definition again where it stands at the keys its gained facts hold, as movedOf's keys were read: every level is read once more at each of its occurrences, past the chain's bound; the property fails."
			}
		]
	})

/**
 * A probed rule's statement over reads of a union reads the union's gained facts once, however many reads of it the
 * rule joins: the union stays one match at every read (analysis/theory/query.ts DefinedMatch), its gained facts
 * computed once and read as each read's facts, each read reading the union's other reads where they stand,
 * `width (width - 1) arms` reads of Node over reads side by side; over a chain of unions, the reads its ratchet counts
 * (judge-size.fixtures.ts unionChainCounted). Distributed into the rule's conjunctions it was one arm for each choice of
 * a rule at every read, the union's rules to the power of its reads (edullm IMPL-TESTS on 5447: the prefixed map
 * response rules, 533 KB and 2158 SELECTs each).
 */
export const aProbedRulesStatementOverReadsOfAUnionReadsTheUnionsGainedFactsOnce = property.exhaust(
	finite(unionsGen),
	{
		needs: {},
		situations: [
			"a union read once",
			"a union read twice",
			"a union read three times",
			"a union of three rules",
			"a chain of unions four deep",
			"a chain of unions each rule reading the level below twice"
		] satisfies ReadonlyArray<ReachedOf<UnionReached>>,
		check: (_, c: Case<UnionReached>) => (unions) =>
			Effect.sync(() => judgedUnions(unions, c.note)),
		oracle: {
			kind: "specification",
			name: "the union: its gained facts once, each read's others where they stand; a chain of unions its counted reads"
		},
		box: "one to three reads of a union of two or three rules over Node, each the nodes of one kind, or a chain one to four deep of unions of two rules each reading the level below once or twice, under a probed rule's check",
		kept: [
			{
				token: ReplayToken(
					"test/unit/physical/judge-size.test.ts#aProbedRulesStatementOverReadsOfAUnionReadsTheUnionsGainedFactsOnce:-:1.1.0"
				),
				reason:
					"A chain of unions one deep, each rule reading the level below twice, its second rule's read of Node at `kind <> 0` under the check's violation `kind > 100`: the read whose range its level excludes at points, split into its disjoint seeks (86b7e39b), read `kind > 100 AND kind < 0` beside `kind > 100 AND kind > 0`, Node five times where four, the point 0 outside the range, its `<>` implied (REDS4's census at dc1f439e)",
				since: "2026-11-29"
			}
		],
		kills: [
			{
				file: "packages/engine/src/analysis/theory/navigate.ts",
				original: "\t\t\t\t\tunions.add(key)",
				replacement: "\t\t\t\t\tunions.size",
				why: "Navigation keeps no union whole and distributes none into the rule's conjunctions, so it reads each union's rules inline, which it refuses (\"a navigation: an imported query of one rule\"): every rule over reads of a union fails to compile; the property fails."
			},
			{
				file: "packages/engine/src/check/checker.ts",
				original: "\t\t\treturn resolved\n",
				replacement:
					'\t\t\treturn resolved.kind === "column" ? this.#slotValue(this.#paramSlot(term.cell, loc), node) : resolved\n',
				why: "Each rule of a union reads the level below at the column its own region re-exposes the unit's channels at, as before, so each rule's read is a node of its own, and a chain of unions three deep reads Node eight times, four deep sixteen; the property fails."
			},
			{
				file: "packages/engine/src/lower/optimize/cte-policy/index.ts",
				original: "\t\t\theld = region\n",
				replacement: "\t\t\tbreak\n",
				why: "A node the rules of a union read is placed in no region, inlined at each read (rule 3, as before), so a chain of unions spells the level below in each rule above it, and four deep reads Node sixteen times; the property fails."
			},
			{
				file: "packages/engine/src/check/checker.ts",
				original: "\t\tthis.cx.carry(node, carries)\n\t\treturn node\n",
				replacement:
					'\t\tthis.cx.carry(node, carries)\n\t\tconst same = (e: ResolvedExpr): boolean => (e.kind === "compare" && e.left.kind === "literal" && e.right.kind === "literal" && canonicalEquals(e.left, e.right)) || exprChildren(e).some((c) => same(c.term))\n\t\tif (this.rule.where.some(same)) {\n\t\t\trefuse("MalformedDescription", this.loc, "a comparison of one term")\n\t\t}\n\t\treturn node\n',
				why: "The checker refuses a comparison of one term in every rule it types, the rules grizzle writes too, as 0331f752 did: union2's first rule matches union1 at kind 0, and navigation, reading union1's first rule there, equates the 0 it matches with the 0 that rule's head fixes, so every chain of unions two deep or more fails to compile; the property fails."
			},
			{
				file: "packages/text/src/base/graph.ts",
				original:
					"\t\tconst at = first === undefined ? virtualRoot : rest.reduce<V | VirtualRoot>(meet, first)\n",
				replacement:
					"\t\tconst at = first === undefined || rest.length > 0 ? virtualRoot : first\n",
				why: "A node several readers read is dominated by none of them, as though its readers met only above every root, so the node the rules of a union read is held in no region and inlined at each read, and a chain of unions three deep reads Node eight times; the property fails."
			}
		]
	}
)

/**
 * A probed containment's statement reads Node its counted times for each depth, width and negation (judge-size.fixtures.ts
 * containmentCounted, a ratchet): a write of Node gains From's facts once, each level's gained facts computed once, and
 * meets To at each gained fact's terms, each rule of To reading its level where it stands there. Flattened, a level
 * above the leaf was an arm for each choice of its rules, 25 to 39 reads one level up and 40 to 87 two, where 14 to 52
 * and 26 to 73. Whole, the reset line's targeted_branch_rule_in_forward_branch_rule on edullm's pantry spelled a
 * definition at the package 3, 4, 7 and 18 times, 465 KB planned in 12.1 s.
 *
 * Oracle: a specification, read off the case: the counted reads of Node by depth, width and negation, at the commit that
 * stated them.
 *
 * Features: a met side of three rules; a negation inside the met side; a union two levels above the leaf.
 */
export const aProbedContainmentReadsNodeItsCountedTimesForEachDepthWidthAndNegation =
	property.exhaust(finite(containmentGen), {
		needs: {},
		situations: [
			"a met side of three rules",
			"a negation inside the met side",
			"a union two levels above the leaf"
		] satisfies ReadonlyArray<ReachedOf<ContainmentReached>>,
		check: (_, c: Case<ContainmentReached>) => (containment) =>
			Effect.sync(() => judgedContainment(containment, c.note)),
		oracle: {
			kind: "specification",
			name: "the counted reads of Node by the containment's depth, width and negation"
		},
		box: "every containment From ⊆ To over a union zero to two levels above a union over Node, To one to three rules each reading it at the fact's terms, with or without a rule that negates a definition over it, judged by probes",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/shapes/region/index.ts",
				original:
					"\t\tcx.computedAt(s.occurrence.source) !== undefined ||\n\t\tregion.occurrences.some((q) => q !== s.occurrence && q.source === s.occurrence.source)\n",
				replacement: "\t\tfalse\n",
				why: "A set the region holds once is read at a key set: the containment's second read of From's level, held once in the region's query, is derived again at each key of the rows before it, Node read nine times where six."
			},
			{
				file: "packages/engine/src/lower/shapes/index.ts",
				original: "\t\tconst region = filteredRegion(node)\n",
				replacement: '\t\tconst region = node.kind === "MatchRegion" ? node : undefined\n',
				why: "A region's CTEs stand in its own SELECT alone, as before, so the negation of To, a SELECT over the region, reads none of them and spells each definition again at every read, each level's inside the one above, and the reads of Node grow with the depth; the property fails."
			},
			{
				file: "packages/engine/src/check/checker.ts",
				original: "\t\t\treturn resolved\n",
				replacement:
					'\t\t\treturn resolved.kind === "column" ? this.#slotValue(this.#paramSlot(term.cell, loc), node) : resolved\n',
				why: "An import at the unit's channels is bound at its reader's region's column, as before, so each rule inside the negation reads a node of its own region, spelled at its read, and a containment with the negation reads Node 15 times, past its 9; the property fails."
			},
			{
				file: "packages/engine/src/analysis/theory/navigate.ts",
				original: `const received = (name: string): string => (minted(name) ? \`in.\${name}\` : name)`,
				replacement: `const received = (name: string): string => \`in.\${name}\``,
				why: "An import receives the unit's channel under a name of each depth, as before, so the leaf restricted to the unit inside a level is another query than the leaf restricted to it at the top, spelled again, and a containment with the negation reads Node 12 times, past its 9; the property fails."
			},
			{
				file: "packages/engine/src/analysis/theory/navigate.ts",
				original: "\t\t\t\tpinnedBy(flatFixed(read.flat, rule.loc)),\n",
				replacement: "\t\t\t\t(e: InferredExpr): InferredExpr => e,\n",
				why: "A filter passes a term its rule fixes to the unit's channel through a channel of its own, as before, so a negation inside To reads the leaf at that channel, another set of values than the unit's, spelled again, and a containment with the negation a level above the leaf reads Node 12 times, past its 9; the property fails."
			},
			{
				file: "packages/engine/src/lower/optimize/cte-policy/index.ts",
				original:
					"\t\t\trestrictedWithin(o.source, region) ||\n\t\t\tsites.some((s) => s.source === o.source)\n",
				replacement: "\t\t\tsites.some((s) => s.source === o.source)\n",
				why: "A union its own correlation restricts at the unit's channels is a correlated site of the region that reads it, as before (the held chain's half key for a held set proving its arms bound), restricted again at those values at each read and spelled there, where it was one CTE of its readers: a containment with the negation reads Node 15 times, past its 9; the property fails."
			}
		]
	})

/**
 * A rule's check over every row, the full violation query the migration that adds the rule runs once (deploy/snapshot
 * violation.ts lawChecks, physical/ddl/rules.ts everyRowCheck), is the size of the definitions it reads, as the judge's
 * statements are: every rule statement reads each import its unfolding multiplies whole (analysis/theory/navigate.ts
 * ImportSharing `perStatement`), and the check, whose region holds every row, computes one no parameter restricts once,
 * one node every read of which joins its rows (lower/optimize/cte-policy rules 5 and 6). Navigated as a unit's statement
 * once was, before 142269847, it was inlined at every read and every union it reads distributed into the rule's
 * conjunctions, the product of the unions' widths at every depth (metis's rehearsal, its reset: the full
 * violation query of targeted_branch_rule_in_forward_branch_rule 1.15 MB, 3,571 SELECTs, 157 UNIONs and 1,281 table
 * reads, planned 20 s over an empty installation, the reset's validate file 26 s of which 23 s its full checks).
 *
 * Oracle: a specification, read off the case: Node read at most as often as the definitions read it, each spelled once.
 *
 * Features: a definition read three times; a chain three deep; a union read three times; a union of three rules; a chain
 * of unions four deep; a chain of unions each rule reading the level below twice.
 */
export const aRulesCheckOverEveryRowReadsEachDefinitionOnceHoweverItsRuleMultipliesIt =
	property.exhaust(finite(everyRowGen), {
		needs: {},
		situations: [
			"a definition read three times",
			"a chain three deep",
			"a union read three times",
			"a union of three rules",
			"a chain of unions four deep",
			"a chain of unions each rule reading the level below twice"
		] satisfies ReadonlyArray<ReachedOf<EveryRowReached>>,
		check: (_, c: Case<EveryRowReached>) => (drawn) =>
			Effect.sync(() => checkedOverEveryRow(drawn, c.note)),
		oracle: {
			kind: "specification",
			name: "the definitions: the check over every row reads Node as often as they read it, each spelled once"
		},
		box: "the chain box's and the union box's cases, every one, under the rule's check over every row",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/optimize/cte-policy/index.ts",
				original:
					'\t\t} else if (cost === "expensive") {\n\t\t\tdecision = shared("materialized", statementScope)\n',
				replacement: '\t\t} else if (cost === "expensive") {\n\t\t\tdecision = inline\n',
				why: "A union the check reads more than once, no parameter restricting it, is inlined at each read rather than computed once (rule 5), every level's union again inside the one above, so three reads of a union of three rules read Node 9 times and a chain of unions four deep, each rule reading the level below twice, 256; the property fails."
			},
			{
				file: "packages/engine/src/check/checker.ts",
				original: "\t\tthis.cx.carry(node, carries)\n\t\treturn node\n",
				replacement:
					'\t\tthis.cx.carry(node, carries)\n\t\tconst same = (e: ResolvedExpr): boolean => (e.kind === "compare" && e.left.kind === "literal" && e.right.kind === "literal" && canonicalEquals(e.left, e.right)) || exprChildren(e).some((c) => same(c.term))\n\t\tif (this.rule.where.some(same)) {\n\t\t\trefuse("MalformedDescription", this.loc, "a comparison of one term")\n\t\t}\n\t\treturn node\n',
				why: "The checker refuses a comparison of one term in every rule it types, the rules grizzle writes too, as 0331f752 did: union2's first rule matches union1 at kind 0, and navigation, reading union1's first rule there, equates the 0 it matches with the 0 that rule's head fixes, so the check over every row of a chain of unions two deep or more fails to compile; the property fails."
			}
		]
	})

/**
 * A probed rule's statements read every delta as an array, an argument of their block, never a session's table: a plan
 * that read a session's table was made again at every COMMIT after the judge emptied it, and its stand-up wrote the
 * catalog at its session's first write.
 */
export const aProbedRulesStatementsReadEveryDeltaAsAnArray = property.exhaust(finite(chainGen), {
	needs: {},
	situations: [
		"a definition read once",
		"a definition read twice",
		"a definition read three times",
		"a chain three deep"
	] satisfies ReadonlyArray<ReachedOf<Reached>>,
	check: (_, c: Case<Reached>) => (chain) => Effect.sync(() => readsDeltasAsArrays(chain, c.note)),
	oracle: {
		kind: "specification",
		name: "the judge's statements: no FROM source a table of pg_temp, and some an unnest of a delta's array"
	},
	box: "every chain of one to three queries over Node, each reading the one below one to three times, under a probed rule's check",
	kept: [],
	kills: [
		{
			file: "packages/engine/src/physical/ddl/deltas.ts",
			original:
				'\tkind: "function",\n\tcall: call("unnest", [{ kind: "plVar", name: variable }]),\n\talias: sourceQualifier(source),\n',
			replacement:
				'\tkind: "table",\n\ttable: { schema: "pg_temp", name: of.delta.name },\n\talias: sourceQualifier(source),\n',
			why: "The judge's statements read a session's delta table, as before the log, so a session stands it up at its first write, writing the catalog, and every plan that reads it is made again after each emptying; the property fails."
		}
	]
})

/**
 * A probed rule over levels of definitions, each negating the one below or each a union whose rules match the one
 * below, a containment into them or a check of them, is judged by one statement for each relation and side, each
 * spelling the target once, each level's definition once, and reading what the write moves of each level once, however
 * deep and wide (analysis/theory/query.ts probe, absentsOf): every statement reads Node at most twice for each rule of
 * the description, levels that negate and levels that match alike. Since STOREDERIVE's canonical relations (8a2fe37d5a)
 * every level is stored in the documents' unit, and Servable too over negating levels, so the judge's statements are
 * its rule's and the levels' upkeeps', each reading the levels below its own by their tables: the bound holds of every
 * one, and the statements over Doc's delta read Node as the box's smallest case does however deep and wide the levels,
 * where the rule's statement over Doc's delta spelled each level once. No statement reads a level live, so what a write
 * moves of a level's rules (movedOf, one query for the rules that bind the same keys) and a level matched whole
 * (DefinedMatch, never an arm for each choice of a rule) are held where a definition is read live: the fold's property
 * below and judge-copies.test.ts. edullm's ledger judged its servable rule, a containment in Servable whose leaves
 * negate definitions that match unions and negate in turn, by 1083 probes of about 800 KB each, the judge's two hours;
 * one statement per block, its rows a path each down the negated arms, still spelled a migration past V8's longest
 * string; and qti's Human within maximum, a check of a definition matching a union beside definitions over Node and
 * Attribute, spelled a statement of 12.75 MB, a row for each choice of one rule at every union it matched.
 */
export const aProbedRuleOverNestedDefinitionsReadsEachDefinitionOnceInOneStatementPerBlock =
	property.exhaust(finite(nestedGen), {
		needs: {},
		situations: [
			"a containment in Servable",
			"a check of Servable",
			"negates the level below",
			"matches the level below",
			"two rules a level",
			"three rules a level",
			"four levels deep"
		] satisfies ReadonlyArray<ReachedOf<NestedReached>>,
		check: (_, c: Case<NestedReached>) => (nested) =>
			Effect.sync(() => judgedNested(nested, c.note)),
		oracle: {
			kind: "specification",
			name: "the description: one statement of the rule per relation and side, Node read at most twice for each rule of the description in each statement of the judge, the rule's and every upkeep's, and the statements over Doc's delta reading Node as the smallest case does, each level read by its table"
		},
		box: "every containment of Session's doc in Servable, and every check of Servable's doc, Servable the docs whose root no level holds, one to four levels, each one rule matching a union of two or three rules over Node and negating the level below, or each a union of two or three rules each matching Node and the level below",
		kept: [],
		kills: []
	})

/**
 * A probed rule over a fold of a union reads the union once in each statement over a delta it reads, the fold at the
 * groups the write touched, which are the keys of the union's facts the write moves (analysis/theory/query.ts movedOf
 * over the fold's body, `bothWays`), never the union read again to confirm those facts, which the fold reads at the
 * same keys. metis's beacon judged Suspended in time, a check over its last presences, a fold of a union of seven
 * rules over TestVisit, Presence, TestSuspension and TestEnd, by a statement over Presence's news of 71.8 KB, 31 MB of
 * planner memory, 23 KB of it the union read again at the presences the beacon moved, before the fold read it there.
 */
export const aProbedRuleOverAFoldOfAUnionReadsTheUnionOnceForTheFoldAtTheGroupsAWriteTouched =
	property.exhaust(finite(foldedGen), {
		needs: {},
		situations: [
			"a check of the fold",
			"a check beside a relation keyed apart",
			"a union of two rules",
			"a union of three rules"
		] satisfies ReadonlyArray<ReachedOf<FoldedReached>>,
		check: (_, c: Case<FoldedReached>) => (folded) =>
			Effect.sync(() => judgedFolded(folded, c.note)),
		oracle: {
			kind: "specification",
			name: "the description: each statement over Mark's delta reads Mark once for each rule of the union over it"
		},
		box: "a check of the last sign of each visit, the greatest of a union of a visit's own sign and one or two rules over Mark, read directly or through a derived relation beside a relation keyed apart",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/theory/query.ts",
				original: '\t\tconst k = r.fields.join(",")\n',
				replacement: '\t\tconst k = r.fields.join(",") + String(groups.size)\n',
				why: "What a write moves of the union is a query for each rule, where the rules that bind the same keys are one: the fold reads the union at the touched groups of each, so a statement over Mark's delta under a union of two rules over Mark reads Mark 4 times, past its 2; the property fails."
			},
			{
				file: "packages/engine/src/analysis/theory/query.ts",
				original: "\t\t\t\t\tconst region = keyed(definitionsKeyed(arm, t.region, depth, loc))\n",
				replacement: "\t\t\t\t\tconst region = definitionsKeyed(arm, t.region, depth, loc)\n",
				why: "A relaxed candidate of a definition's facts reads the definition again as it stands at the keys it moved, so the fold's touched groups read the union over Mark once more before the fold reads it, twice each rule over Mark in the statement over Mark's news, as metis's beacon did; the property fails."
			}
		]
	})
