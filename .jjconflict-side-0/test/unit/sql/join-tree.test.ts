/**
 * A level's join tree (sql/bind.ts levelJoins): the binding states each level's join problem as the tree PostgreSQL's
 * join search builds (joinrels.c join_search_one_level), so the plan advice holding PostgreSQL to it names an order
 * PostgreSQL can build. PostgreSQL joins a set of relations to one it is linked to (a clause reads both, an equivalence
 * class holds a member of each, or one reads the other laterally), and to one it is not only where the set is linked to
 * nothing at all; a relation reading another laterally joins on the inner side of a join whose outer side holds it, or
 * within a group that join builds on its inner side. Magic-sets' read by slot, `course r1, LATERAL (seat at $2) r2,
 * LATERAL (seat_grade at r1's and r2's columns) r4`, carried JOIN_ORDER(v3 r2 r4), whose join of v3 and r2 PostgreSQL
 * never builds (its plan JOIN_ORDER(v3 (r2 r4))), and page-keys' dashboard windows the same (JOIN_ORDER(v4@r10 (r12@r10
 * r13@r10) r15@r10)).
 *
 * A case draws a level of one to twelve entries, each a scan of one MATERIALIZED CTE or a LATERAL derived table of its
 * scan fenced by OFFSET 0, read per row or once a value of an earlier entry's x its query reads, with clauses between
 * drawn pairs (equalities and orders), each the level's where its later entry is a scan and a lateral read of the
 * earlier where it is a derived table, and CTE scans' columns fixed by a parameter.
 *
 * Property, for every level: the top level's tree holds every entry once; past join_collapse_limit its first eight
 * entries are a problem of their own, the first member of the next, and so on (initsplan.c deconstruct_recurse); in
 * each join every member's lateral reads are held by the members before it or by an enclosing join's, every member is
 * linked to the members before it unless those are linked to nothing outside them (or, the first join of two entries,
 * the second is, PostgreSQL trying each entry's joins at its search's first level), or hold every entry of their problem
 * linked to nothing and are linked to none of the rest, which PostgreSQL's last-ditch join joins clauselessly
 * (joinrels.c join_search_one_level), and a level linked left-deep in its
 * FROM's order is joined in that order, flat; a member reading the members before it laterally joins by a nested loop,
 * memoized exactly where it is an entry read once a value of what its query reads, no clause moved into it, which
 * reads members before it alone, one at least, and is joined to them by no clause the level keeps and no class of no
 * fixed value, a join clause beside which PostgreSQL builds no cache of rows it proves unique (joinpath.c
 * get_memoize_path, its cache keyed by its lateral reads alone); and a set join by a hash exactly where a class of no
 * fixed value holds a member of it and one of the members before it (equivclass.c generate_join_implied_equalities).
 *
 * Oracle: a specification, the links, lateral reads and classes read off the drawn level (join-tree.fixtures.ts
 * levelFacts), apart from the binding's.
 *
 * Features: a level linked left-deep; an entry reading one nothing before it is linked to, joined in a group; a cross
 * product; a level past join_collapse_limit; a set join hashed and one whose classes hold fixed values; a group read by
 * a nested loop; an entry read once a value, memoized.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Order } from "effect"
import { type FromSource, type Select, statedSourceAlias } from "#compiler/sql/ast.ts"
import { bindSelect } from "#compiler/sql/bind.ts"
import { AdviceScope } from "#compiler/sql/naming.ts"
import { type JoinMember, memberItems } from "#compiler/sql/plan.ts"
import { catalog } from "#test/unit/sql/bind.fixtures.ts"
import {
	levelFacts,
	type TreeFeature,
	treeCaseGen,
	treeFeatures,
	treeStatement
} from "#test/unit/sql/join-tree.fixtures.ts"

/** The places `from` to `to`, none where `to` is below `from`. */
const range = (from: number, to: number): ReadonlyArray<number> =>
	Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i)

/** The written alias of each entry of a bound statement's top level, in FROM order. */
const topAliases = (bound: Select): ReadonlyArray<string> => {
	const body = bound.body
	const from = body.kind === "core" ? body.from : []
	const sources = Arr.flatMap(from, (item): ReadonlyArray<FromSource> =>
		item.kind === "joins" ? [item.first, ...Arr.map(item.steps, (s) => s.source)] : [item]
	)
	return Arr.map(sources, (s) => defined(statedSourceAlias(s), "an entry's alias"))
}

/** A level's join tree is the one PostgreSQL's join search builds, and each join's method one it can run. */
export const aLevelsJoinTreeIsOnePostgreSqlsJoinSearchBuildsAndEachMethodOneItCanRun =
	property.explore(treeCaseGen, {
		needs: {},
		situations: treeFeatures,
		check: (_, c: Case<TreeFeature>) => (drawn) =>
			Effect.sync(() => {
				const bound = bindSelect(treeStatement(drawn), new AdviceScope(), catalog)
				const placeOf = new Map(Arr.map(topAliases(bound.statement), (a, at) => [a, at] as const))
				const top = Option.getOrUndefined(
					Arr.findFirst(bound.plan.levels, (l) => l.kind === "joins" && l.name.kind === "top")
				)
				const root = defined(
					top?.kind === "joins" ? top.problem : undefined,
					"the top level's join problem"
				)
				const facts = levelFacts(drawn)
				const n = drawn.entries.length
				const all = range(0, n - 1)
				const placesOf = (member: JoinMember<unknown>): ReadonlyArray<number> =>
					Arr.map(memberItems(member), (i) => defined(placeOf.get(i.alias), `entry ${i.alias}`))
				const sorted = (places: ReadonlyArray<number>): ReadonlyArray<number> =>
					Arr.sort(places, Order.Number)
				const named = (places: Iterable<number>) => Arr.join(Arr.map([...places], String), ", ")
				assertThat(placesOf(root), setOf(all), "the tree holds every entry once")
				/** Each problem's own entries, nested past join_collapse_limit: the first's eight, each next's seven. */
				const problemsOf = (m: JoinMember<unknown>): ReadonlyArray<ReadonlyArray<number>> =>
					m.kind === "tree" && m.tree.first.kind === "tree"
						? [
								...problemsOf(m.tree.first),
								sorted(Arr.flatMap(m.tree.joined, (j) => placesOf(j.member)))
							]
						: [sorted(placesOf(m))]
				const problems = problemsOf(root)
				const expected: Array<ReadonlyArray<number>> = [range(0, Math.min(n, 8) - 1)]
				for (let from = 8; from < n; from += 7) {
					expected.push(range(from, Math.min(n, from + 7) - 1))
				}
				assert.deepEqual(
					problems,
					expected,
					"past join_collapse_limit, each problem holds its own entries"
				)
				if (problems.length > 1) {
					c.note("a level past join_collapse_limit, nested")
				}
				const linkedBy = (
					links: ReadonlyArray<ReadonlySet<number>>,
					places: ReadonlySet<number>,
					to: ReadonlySet<number>
				) => Arr.some([...places], (p) => Arr.some([...(links[p] ?? [])], (q) => to.has(q)))
				const linkedTo = (places: ReadonlySet<number>, to: ReadonlySet<number>) =>
					linkedBy(facts.linked, places, to)
				const holds = (k: { readonly entries: ReadonlySet<number> }, places: ReadonlySet<number>) =>
					Arr.some([...k.entries], (e) => places.has(e))
				const keyedBy = (inner: ReadonlySet<number>, outer: ReadonlySet<number>) =>
					Arr.some(facts.classes, (k) => !k.fixed && holds(k, inner) && holds(k, outer))
				/** Every join of `member`'s tree, its first a problem of its own where it is a tree, beneath `outer`. */
				const free = (p: number) => (facts.linked[p]?.size ?? 0) === 0
				const judge = (
					member: JoinMember<unknown>,
					outer: ReadonlySet<number>,
					problem: ReadonlySet<number>
				): void => {
					if (member.kind === "item") {
						return
					}
					judge(member.tree.first, outer, new Set(placesOf(member.tree.first)))
					const before = new Set(placesOf(member.tree.first))
					for (const j of member.tree.joined) {
						const own = new Set(placesOf(j.member))
						const reads = new Set(
							Arr.filter(
								Arr.flatMap([...own], (p) => [...(facts.reads[p] ?? [])]),
								(p) => !own.has(p)
							)
						)
						assert.ok(
							Arr.every([...reads], (p) => before.has(p) || outer.has(p)),
							`entries ${named(own)} join where their lateral reads ${named(reads)} are held`
						)
						const linked = linkedTo(own, before)
						const isolated = !linkedTo(before, new Set(Arr.filter(all, (p) => !before.has(p))))
						const left = Arr.filter([...problem], (p) => !before.has(p))
						const lastDitch =
							Arr.every(Arr.filter([...problem], free), (p) => before.has(p)) &&
							!linkedTo(new Set(left), before)
						const levelTwo =
							before.size === 1 &&
							own.size === 1 &&
							!linkedTo(own, new Set(Arr.filter(all, (p) => !own.has(p))))
						assert.ok(
							linked || isolated || levelTwo || lastDitch,
							`entries ${named(own)} join entries ${named(before)} linked to them, either linked to nothing else, or by the last-ditch join`
						)
						if (!linked) {
							c.note("entries linked to nothing before them, a cross product")
						}
						const lateral =
							j.member.kind === "item"
								? Arr.some([...own], (p) => drawn.entries[p]?.kind !== "scan")
								: Arr.some([...reads], (p) => before.has(p))
						const memoized =
							j.member.kind === "item" &&
							Arr.some(
								[...own],
								(p) => drawn.entries[p]?.kind === "perValue" && (facts.pushed[p]?.size ?? 0) === 0
							) &&
							reads.size > 0 &&
							Arr.every([...reads], (p) => before.has(p)) &&
							!keyedBy(own, before) &&
							!linkedBy(facts.partners, own, before)
						const expected = memoized
							? "memoize"
							: lateral
								? "nestedLoop"
								: keyedBy(own, before)
									? "hash"
									: "nestedLoop"
						assert.equal(
							j.join,
							expected,
							`entries ${named(own)} join entries ${named(before)} by their method`
						)
						if (memoized) {
							c.note("an entry read once a value of the entries before it, memoized")
						}
						if (j.member.kind === "tree") {
							c.note("an entry reading one no entry before it is linked to, joined in a group")
							if (lateral) {
								c.note(
									"a group on a join's inner side reading the entries before it, a nested loop"
								)
							}
							judge(j.member, new Set([...outer, ...before]), problem)
						} else if (!lateral && expected === "hash") {
							c.note("a set join keyed by a class of no fixed value, hashed")
						} else if (
							!lateral &&
							Arr.some(facts.classes, (k) => holds(k, own) && holds(k, before))
						) {
							c.note("a set join whose classes each hold a fixed value, a nested loop")
						}
						for (const p of own) {
							before.add(p)
						}
					}
				}
				judge(root, new Set(), new Set(placesOf(root)))
				const linkedLeftDeep = Arr.every(range(1, n - 1), (k) =>
					linkedTo(new Set([k]), new Set(range(0, k - 1)))
				)
				if (linkedLeftDeep && n > 1) {
					c.note("a level linked left-deep in its FROM's order")
					const flat = (m: JoinMember<unknown>): ReadonlyArray<number> =>
						m.kind === "item"
							? placesOf(m)
							: [
									...flat(m.tree.first),
									...Arr.flatMap(m.tree.joined, (j) =>
										j.member.kind === "item" ? placesOf(j.member) : [-1]
									)
								]
					assert.deepEqual(flat(root), all, "a level linked left-deep joins in its FROM's order")
				}
			}),
		oracle: {
			kind: "specification",
			name: "PostgreSQL's join search: the links, lateral reads and equivalence classes of the drawn level"
		},
		kept: [
			{
				token: ReplayToken(
					"test/unit/sql/join-tree.test.ts#aLevelsJoinTreeIsOnePostgreSqlsJoinSearchBuildsAndEachMethodOneItCanRun@small-stack:-:1.3.1.1.1.0.2.0.2.0.0.1.0.2.0.0.1.1.0"
				),
				reason:
					"Three LATERAL derived tables before a CTE scan whose x is fixed, the first's x equal to it in two clauses alike: the binding reads the WHERE's conjuncts once each, so the first's x is fixed by the one clause, pushed into its query, and nothing links the first to the scan; the model read the second clause as the level's, a link, and refused the tree's cross products (rotating 0xe9814fdc, case 90)",
				since: "2026-12-08"
			},
			{
				token: ReplayToken(
					"test/unit/sql/join-tree.test.ts#aLevelsJoinTreeIsOnePostgreSqlsJoinSearchBuildsAndEachMethodOneItCanRun@small-stack:-:0.3.0.0.1.0.0.0.0.0.0.0.4.0.0.0.0.1.0.1.0.0.1.0.2.0.0.1.2.0.0.0.1.1.0.0"
				),
				reason:
					"Ten entries, the third a LATERAL derived table, e0's x fixed and equal to e1's, e3's and twice to e2's: the binding takes the WHERE's conjuncts once each before it reads them at the values its level fixes (sql/bind.ts conjunctsOf), so e2's x is fixed by the one clause, pushed into its query, and nothing links e2; a binding that read both copies at the values read the second, e2's x fixed by the first, as `$1 = $1`, no entry, and stated it as written, a lateral read of e0 that joined e2 after e0 and e1 (rotating 0x85f235d5, case 18)",
				since: "2026-12-08"
			},
			{
				token: ReplayToken(
					"test/unit/sql/join-tree.test.ts#aLevelsJoinTreeIsOnePostgreSqlsJoinSearchBuildsAndEachMethodOneItCanRun@small-stack:0:0.3.1.0.1.0.0.1.1.0.0.0.2.7.0.1.1.1.8.0.1.1.1.2.3.1.4.1"
				),
				reason:
					"Ten entries, e0 a LATERAL derived table equal at y to e7's and to e8's, two CTE scans whose y is fixed: the binding reads `e0.y = e7.y` at the values as `e0.y = $1`, pushed into e0's query, and `e0.y = e8.y` as `$1 = $1`, a fix restated, which it states nowhere (sql/bind.ts restatesFix), so nothing links e0 at the level; the model kept the second clause as the level's, a link of e0 to e8, and refused the tree's cross product of e0 and e1 (floor 0x4c5ee93e, case 24)",
				since: "2026-12-08"
			},
			{
				token: ReplayToken(
					"test/unit/sql/join-tree.test.ts#aLevelsJoinTreeIsOnePostgreSqlsJoinSearchBuildsAndEachMethodOneItCanRun:-:0.3.0.0.0.0.2.1.0.2.0.0.0.0.3.1.6.0.0.0.7.0.0.0.0.7.4.0.0.0.0"
				),
				reason:
					"Ten entries, e4 read once a value of e1's x and e6 of e0's, the rest CTE scans, e0's, e1's and e4's x each below e7's: the level joins e0, e6, e7 and e1 before e4, its lateral read held and `e4.x < e7.x` a clause the level keeps beside e7, a join clause no parameter of e4's scan holds, so e4 joins by a plain nested loop; a binding that read such a clause's volatility alone memoized e4, a cache PostgreSQL builds beside such a clause only of rows it cannot prove unique (rotating 0x988725e7, case 137)",
				since: "2026-12-08"
			}
		],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "const joinCollapseLimit = 8\n",
				replacement: "const joinCollapseLimit = 64\n",
				why: "A level past join_collapse_limit is one problem: PostgreSQL plans its first eight entries apart, and the flat tree names no problem it plans."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					"\t\t\t\t(reaching === undefined\n\t\t\t\t\t? undefined\n\t\t\t\t\t: unitOf(spineOf(groupOf(reaching, left), new Set([...outer, ...joinedPlaces])), [])) ??\n",
				replacement: "",
				why: "Every level is joined left-deep: an entry reading one no entry before it is linked to joins as a cross product, a join PostgreSQL never builds while the entries before it are linked to another (magic-sets' JOIN_ORDER(v3 r2 r4), its plan v3 (r2 r4))."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					"\t\t\t...components.filter((c) => !past(c)).toSorted(byPlace),\n\t\t\t...components.filter(past).toSorted(bySize)\n",
				replacement: "\t\t\t...components.toSorted(byPlace)\n",
				why: "A problem's components join in the FROM's order whatever they link past it: an entry linked to one of a later problem drives a cross product, a join PostgreSQL builds only of a set linked to nothing outside it (a level of nine CTE scans, the first compared with the ninth, joined (e0 e1 …))."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					"\t\t\t\t\tfixes\n\t\t\t\t\t\t.getOrInsertComputed(e.ref.table, () => new Map())\n\t\t\t\t\t\t.set(e.ref.column, { value, by: e.by })\n\t\t\t\t\tgrew = true\n",
				replacement: "",
				why: "A column its level fixes stays itself in the level's other equalities: a LATERAL derived table's equality with a CTE scan's column the level fixes to $1 reads the scan laterally and joins after it, where PostgreSQL reads the column as $1 pushed into the derived table, which then reads and links nothing at the level."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\tif (classes.fixed.has(r)) {\n\t\t\tcontinue\n\t\t}\n",
				replacement: "",
				why: "A class holding a value the level fixes keys a hash: a set join whose classes each hold a fixed value is carried HASH_JOIN, where PostgreSQL draws no join clause from such a class, stating each member's equality with the value instead (equivclass.c generate_base_implied_equalities_const), and has no clause to hash on."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\t\tif (fixed !== c && restatesFix(r)) {\n",
				replacement: "\t\t\tif (false) {\n",
				why: "A fix restated stays a condition: beside `e7.y = $1 AND e8.y = $1`, `e0.y = e7.y` reads `e0.y = $1`, pushed into the LATERAL derived table e0, and `e0.y = e8.y` reads `$1 = $1` and stands as written, a filter true of every row the level reads that links e0 to e8, where nothing else links e0 at the level (the kept case of e0 equal at y to e7's and e8's)."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: '\t\t\treturn member.kind === "item" && memoized(unit, before)\n',
				replacement: '\t\t\treturn member.kind === "item" && false\n',
				why: "An entry read once a value of what it reads joins by a plain nested loop, derived again for every row before it where PostgreSQL's cache keyed by its lateral reads derives it once a value (a served read's correlated take beneath 6,600 rows of three values read 1.29M buffers, memoized 371)."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\t\t!keysJoin(classes, [], own, earlier) &&\n",
				replacement: "",
				why: "An entry read once a value is memoized beside a class of no fixed value holding a member of it and one before it, a join clause no parameter of its scan holds: where PostgreSQL proves its rows unique for the join it builds no cache beside such a clause, and the advice names a memoized nested loop its plan never states."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					"\t\t\t\treturn !read.some((a) => own.has(a)) || (!volatile(c) && !read.some((a) => earlier.has(a)))\n",
				replacement: "\t\t\t\treturn !read.some((a) => own.has(a)) || !volatile(c)\n",
				why: "An entry read once a value is memoized beside a clause the level keeps reading it and one before it, a join clause no parameter of its scan holds: where PostgreSQL proves its rows unique for the join it builds no cache beside such a clause, and the advice names a memoized nested loop its plan never states (the kept case of e4 below e7)."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\tconst widened = pushed.some((c) => [...qualifiersOf(c)].some(earlier))\n",
				replacement: "\t\tconst widened = false\n",
				why: "An entry read once a value stays so with a conjunct of its level reading an earlier entry pushed into it, a lateral read the lowering never vouched hashes: the advice names a memoized nested loop keyed by a value PostgreSQL may have no hash for."
			}
		]
	})
