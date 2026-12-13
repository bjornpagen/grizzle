/**
 * Advice printing (sql/advice.ts printAdvice): a plan's advice holds exactly the atoms the plan states, each read back
 * by PostgreSQL's advice parser as the plan names it. The advice is what pg_plan_advice holds the planner to, every plan
 * and replan of a statement (CARRY-THE-PLAN §04), so an atom too few leaves a choice to the planner, the tie that read
 * 1,887 buffers for a 4-buffer key read; an atom too many disables a plan PostgreSQL then cannot take, a scan kind the
 * index cannot run among them; and an identifier the parser reads otherwise names a relation or an index the plan never
 * meant, a tag's name read as the tag.
 *
 * A case draws a plan of one to three levels, each the statement's top or one a scope's alias names, each a join problem
 * of one item or a tree of them, a join's members joined by a nested loop or a hash join, a member a tree of its own to
 * two levels deep, its first a problem planned apart or a joined one a group on the join's inner side, its items'
 * range-table order drawn apart from their join order; or a UNION ALL's append level; each item read whole, through
 * an index, at tuple ids or as rows of no stored relation; an index of several access methods, whether it returns what it stores, the columns
 * it stores and the ones its read needs drawn from one small pool, and its name and schema plain, capitalized, quoted,
 * or a tag's name.
 *
 * Properties, for every plan: the advice parses (pg_plan_advice's grammar, a second implementation of its reading of
 * identifiers, targets and indexes), and its atoms are the plan's (CARRY-DOMAIN.md §5) as a multiset: a join order per
 * level of two items or more, nested as its tree nests on a join's inner side and a first member's unrolled into it,
 * outer-deep, as pg_plan_advice unrolls a join's outer side, a method per joined member, a tree named as the set of its items
 * in their range-table order, a scan per stored relation, index-only exactly where its index
 * returns and stores every column the read needs, and no Gather per item.
 *
 * Oracle: a specification, the domain's atoms of the plan, and an independent reading of the printed text.
 *
 * Features: a join order, a hash join, an index-only scan, an index scan of a covering index that returns nothing, a
 * sequential scan, a tid scan, a named level, a quoted name, a tag's name, a member joining several items nested, and
 * one on a join's inner side named as its set; and, of a staged call's advice (sql/advice.ts printStagedAdvice), a
 * staged input, of a serial or a parallel level.
 */

import { map } from "@bjornpagen/testing/gen"
import { assertThat, multisetOf } from "@bjornpagen/testing/matcher"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { printAdvice, printStagedAdvice } from "#compiler/sql/advice.ts"
import { type JoinedMember, type JoinMember, levelItems } from "#compiler/sql/plan.ts"
import {
	type AdviceFeature,
	adviceFeatures,
	atomText,
	parsedAtoms,
	planGen,
	readsBare,
	statedAtoms,
	withInputs
} from "#test/support/unit/sql/advice.fixtures.ts"

/** Every member a join tree joins after a join's first, a member's own joins after it. */
const joinsOf = (member: JoinMember<unknown>): ReadonlyArray<JoinedMember<unknown>> =>
	member.kind === "item"
		? []
		: [
				...joinsOf(member.tree.first),
				...Arr.flatMap(member.tree.joined, (j) => [j, ...joinsOf(j.member)])
			]

/** A plan's advice parses as pg_plan_advice reads it, and holds exactly the atoms the plan states. */
export const aPlansAdviceParsesAsPgPlanAdviceReadsItAndHoldsExactlyTheAtomsThePlanStates =
	property.explore(planGen, {
		needs: {},
		situations: adviceFeatures,
		check: (_, c: Case<AdviceFeature>) => (plan) =>
			Effect.sync(() => {
				const advice = printAdvice(plan)
				assertThat(
					Arr.map(parsedAtoms(advice), atomText),
					multisetOf(Arr.map(statedAtoms(plan, "bound"), atomText))
				)
				for (const level of plan.levels) {
					const items = levelItems(level)
					if (items.length > 1) {
						c.note("join order")
					}
					const joins = level.kind === "joins" ? joinsOf(level.problem) : []
					if (Arr.some(joins, (j) => j.join === "hash")) {
						c.note("hash join")
					}
					if (
						level.kind === "joins" &&
						level.problem.kind === "tree" &&
						level.problem.tree.first.kind === "tree"
					) {
						c.note("a member joining several items, nested")
					}
					if (Arr.some(joins, (j) => j.member.kind === "tree")) {
						c.note("a nested member on a join's inner side, named as its set")
					}
					if (level.name.kind === "named") {
						c.note("named level")
					}
					if (level.parallelism === "serial") {
						c.note("a serial planning's level, no NO_GATHER")
					}
					if (level.kind === "append") {
						c.note("a UNION ALL's append level")
					} else if (level.appended.length > 0) {
						c.note("an append member")
					}
					for (const { scan } of items) {
						switch (scan.kind) {
							case "seq":
								c.note("sequential scan")
								break
							case "tid":
								c.note("tid scan")
								break
							case "bitmap":
								c.note("bitmap heap scan")
								break
							case "rows":
							case "input":
								break
							case "produced":
								c.note("rows the scan makes, no NO_GATHER")
								break
							case "catalog":
								c.note("a read of the system catalog, no atom")
								break
							case "index": {
								const covered = Arr.every(scan.needs, (col) => Arr.contains(scan.index.stores, col))
								if (covered && scan.index.returns) {
									c.note("index-only scan")
								}
								if (covered && !scan.index.returns) {
									c.note("index scan of a covering index that returns nothing")
								}
								const { schema, name } = scan.index.name
								if (Arr.some([schema, name], (n) => !readsBare(n))) {
									c.note("quoted name")
								}
								if (Arr.some([schema, name], (n) => n === "seq_scan" || n === "no_gather")) {
									c.note("a tag's name")
								}
								break
							}
						}
					}
				}
			}),
		oracle: {
			kind: "specification",
			name: "the domain's atoms of the plan, and pg_plan_advice's reading of the printed text"
		},
		kept: [
			{
				token: ReplayToken(
					"test/unit/sql/advice.test.ts#aPlansAdviceParsesAsPgPlanAdviceReadsItAndHoldsExactlyTheAtomsThePlanStates@small-stack:1ffff.8:1.0.0.1.0.0.0.1.0.0.0.1.1.0.0.0.0.0"
				),
				reason:
					"the full suite at a1cb0b56 (floor seed 0xc6758bee, case 8), shrunk: a join whose first member is a tree of r2 and r3, r4 joined after it, which the printer advises JOIN_ORDER(r2@r1 r3@r1 r4@r1) since 6b7edd47, as pg_plan_advice unrolls a join's outer side, where the specification bracketed the first member: the specification unrolls it",
				since: "2026-12-10"
			}
		],
		kills: [
			{
				file: "packages/engine/src/sql/advice.ts",
				original:
					'\t\ttree.first.kind === "item" ? at(tree.first.item) : treeOrder(tree.first.tree, at),\n',
				replacement: "\t\torderText(tree.first, at),\n",
				why: "A join's first member joining several items is bracketed in its join order, where pg_plan_advice unrolls a join's outer side into the order: the kept join of (r2 r3) and r4 reads JOIN_ORDER(( r2@r1 r3@r1 ) r4@r1)."
			},
			{
				file: "packages/engine/src/sql/advice.ts",
				original: `): string => (member.kind === "item" ? at(member.item) : \`(\${treeOrder(member.tree, at)})\`)\n`,
				replacement:
					'): string => (member.kind === "item" ? at(member.item) : treeOrder(member.tree, at))\n',
				why: "A member joining several items is advised flat in its join's order: a problem PostgreSQL plans apart, or a group it builds on a join's inner side, reads as items of the one join, an order PostgreSQL builds no join of."
			},
			{
				file: "packages/engine/src/sql/advice.ts",
				original: `(\${j.member.range.map(named).join(" ")})`,
				replacement: `(\${treeOrder(j.member.tree, at)})`,
				why: "A group on a join's inner side is named in its join order, not its items' range-table order, the set pg_plan_advice prints of the join (NESTED_LOOP_PLAIN((r19@r16 v4@r16)) where v4 is a whole view's table it pulls up after r19)."
			},
			{
				file: "packages/engine/src/sql/advice.ts",
				original: '\t\tcase "bitmap":\n\t\t\treturn [`BITMAP_HEAP_SCAN(',
				replacement: '\t\tcase "bitmap":\n\t\t\treturn [`SEQ_SCAN(',
				why: "A read through an index's bitmap is advised as a sequential scan: the relation is read whole, and the parsed atoms hold a SEQ_SCAN the plan states no read of."
			},
			{
				file: "packages/engine/src/sql/advice.ts",
				original: "\t\t...scanned.flatMap((item) => noGather(level, item, at(item)))",
				replacement:
					"\t\t...scanned.slice(0, 1).flatMap((item) => noGather(level, item, at(item)))",
				why: "A joined item or an append member may run under a Gather; its NO_GATHER atom is missing."
			},
			{
				file: "packages/engine/src/sql/advice.ts",
				original:
					'\t\tcase "rows":\n\t\tcase "input":\n\t\t\treturn true\n\t\tcase "tid":\n\t\tcase "produced":\n\t\tcase "catalog":\n\t\t\treturn false',
				replacement:
					'\t\tcase "rows":\n\t\tcase "input":\n\t\tcase "tid":\n\t\tcase "produced":\n\t\t\treturn true\n\t\tcase "catalog":\n\t\t\treturn false',
				why: "Rows the scan makes and a Tid Scan carry a NO_GATHER, an atom of a choice PostgreSQL never has: no partial path reads them."
			},
			{
				file: "packages/engine/src/sql/advice.ts",
				original:
					'\t\tcase "rows":\n\t\tcase "input":\n\t\t\treturn true\n\t\tcase "tid":\n\t\tcase "produced":\n\t\tcase "catalog":\n\t\t\treturn false',
				replacement:
					'\t\tcase "rows":\n\t\tcase "input":\n\t\tcase "tid":\n\t\tcase "produced":\n\t\tcase "catalog":\n\t\t\treturn true',
				why: "A read of the system catalog carries a NO_GATHER, an atom of a relation PostgreSQL plans by its own costs, which the advice holds none of."
			},
			{
				file: "packages/engine/src/sql/advice.ts",
				original: '\tlevel.parallelism === "parallel" && gathers(item.scan)',
				replacement: "\tgathers(item.scan)",
				why: "A level of a serial planning carries NO_GATHER atoms, of choices PostgreSQL never has: it plans no partial path of a write."
			},
			{
				file: "packages/engine/src/sql/index-ref.ts",
				original: "\tindex.returns && needs.every((c) => index.stores.includes(c))",
				replacement: "\tneeds.every((c) => index.stores.includes(c))",
				why: "An index that returns nothing is advised an index-only scan, which PostgreSQL cannot run."
			},
			{
				file: "packages/engine/src/sql/advice.ts",
				original:
					"const ident = (name: string): string => (isBare(name) && !tags.has(name) ? name : quoted(name))",
				replacement: "const ident = (name: string): string => (isBare(name) ? name : quoted(name))",
				why: "An index named as a tag prints bare, and the parser reads the tag."
			},
			{
				file: "packages/engine/src/sql/advice.ts",
				original: '\t\tlevel.name.kind === "top" ? ident(alias) : within(alias, level.name.name)',
				replacement: "\t\tident(alias)",
				why: "A read inside a named level is targeted at the top, a relation of no level the plan named."
			}
		]
	})

/**
 * A plan's advice where its call stages its inputs (sql/advice.ts printStagedAdvice) parses as pg_plan_advice reads it
 * and holds exactly the atoms the plan states under "staged": its Bind advice's, and for each input item the stage's
 * sequential scan at the level of the item's own alias, with its NO_GATHER where the item's level plans in parallel.
 */
export const aPlansStagedAdviceHoldsItsBindAtomsAndEachStagedInputsScanOfItsStage =
	property.explore(map(planGen, withInputs), {
		needs: {},
		situations: ["a staged input", "a staged input of a parallel level"] as const,
		check: (_, c: Case<"a staged input" | "a staged input of a parallel level">) => (plan) =>
			Effect.sync(() => {
				assertThat(
					Arr.map(parsedAtoms(printStagedAdvice(plan)), atomText),
					multisetOf(Arr.map(statedAtoms(plan, "staged"), atomText))
				)
				for (const level of plan.levels) {
					const items =
						level.kind === "joins" ? [...levelItems(level), ...level.appended] : level.members
					if (Arr.some(items, (item) => item.scan.kind === "input")) {
						c.note(
							level.parallelism === "parallel"
								? "a staged input of a parallel level"
								: "a staged input"
						)
					}
				}
			}),
		oracle: {
			kind: "specification",
			name: "the domain's atoms of the plan under a staged call, and pg_plan_advice's reading of the printed text"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/advice.ts",
				original: "\tserial: () => []",
				replacement: `\tserial: (at) => [\`NO_GATHER(\${at})\`]`,
				why: "A stage read at a level of a serial planning carries a NO_GATHER, of a choice PostgreSQL never has there."
			},
			{
				file: "packages/engine/src/sql/advice.ts",
				original: `\t\t\treturn [\`SEQ_SCAN(\${at})\`, ...stageGathers[level.parallelism](at)]`,
				replacement: "\t\t\treturn [...stageGathers[level.parallelism](at)]",
				why: "A staged input's stage is advised no scan, so PostgreSQL chooses one over a stage it estimates by its pages."
			}
		]
	})
