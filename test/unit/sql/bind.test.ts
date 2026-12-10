/**
 * The binding (sql/bind.ts bindStatement): every read of a stored table is bound as its level fixes it, where the read
 * stands: a seek at the columns a B-tree holds that its level fixes, a literal, a placeholder or an enclosing level's
 * column, where one of them holds many values; a probe, every binding its index's, where one binds it to a column of an
 * item before it; a whole read where it binds only columns of few values or none; and beneath a window function, the
 * reader's equality pushed into the window's query only at a column every window partitions by. The bound plan names
 * each read under the scope's alias, which the bound statement reads it by, so its advice holds PostgreSQL to that read.
 *
 * Property: over T(a, b, f, v, d) keyed by a, of a and b of many values, f of few, v a vector keyed by pgvector's B-tree
 * class through its `=`, and d no B-tree holds, and S(k, w) keyed by k: a read of T at its level's top, after S joined
 * at T.b = S.k, beneath S's EXISTS at T.a = S.k, or through a window over T partitioned by a at a reader's equality of
 * a or of b, or inside T's groups by b that S is joined to at b, or in a fenced arm of a UNION nested in another's arm
 * that S's EXISTS equates at a with S's key, at a drawn set of literal equalities of a, b, f, v and
 * d: the bound statement reads T once, and the plan's item of the alias it reads T by is what the specification says
 * (bind.fixtures.ts `specified`), its scan, whether a probe's, and its bound columns; every alias the plan names is the
 * scope's, once; a read through T's whole view is planned under the alias its body names T by (sql/naming.ts
 * wholeViewAlias), which PostgreSQL plans T under once it flattens the view, bound as T's, and a second read of the view
 * at its level is a level of its own, T planned there under that alias; and groups of T joined to S at b, read at a
 * fixed key a of T, are read per row of S at a and b, and joined so with no key of T fixed, whether they group T itself
 * or a CTE of T's rows, are derived once, no LATERAL, their join's condition left
 * their level's and the level joining them by a hash, never derived again for each row of S (read-once's CTE scan run
 * 52 times, 1,800 rows each).
 *
 * Oracle: the specification of the binding rules.
 *
 * Features: a seek at a literal; a whole read of few values alone; a probe driven by an earlier item; a seek at an
 * enclosing level's column; a seek beneath a window at its partition, and a whole read beneath it at no partition; an
 * extension's equality bound; a column no B-tree holds left a filter; a derived table joined to an earlier item by a
 * hash; a derived table over a stored read that no key of it binds, joined to an earlier item by a hash, and one read
 * per earlier row at its stored read's key; a whole view's read named by its body's alias;
 * a whole view read twice at one level, the second a level of its own; a reader's conjunct moved through every arm of a
 * fenced UNION nested in another's arm, binding the read there; a reader's conjunct over a column its derived table
 * fixes, placed where the value is, and over one it holds at two values, S's key and a literal, stated in its rows as
 * written (sql/bind.ts equalityFixes); a probe of a group in its order and of its last row, each an ordered seek of its
 * group then its order, and one in an order no B-tree holds, an internal compiler error.
 */

import { assert, nonEmpty } from "@bjornpagen/testing/assert"
import { boolean, element, finite, int, steeredAt } from "@bjornpagen/testing/gen"
import { assertThat, multisetOf, setOf } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import { regex } from "arkregex"
import { Array as Arr, Effect, Formatter, Option, Record as Rec, String as Str } from "effect"
import { nameKey } from "#compiler/sql/ast.ts"
import { bindBlock, bindSelect, bindStatement, keyedReads } from "#compiler/sql/bind.ts"
import { col, keyedSet, select, table, target } from "#compiler/sql/build.ts"
import { AdviceScope } from "#compiler/sql/naming.ts"
import { levelItems, planRequests, scannedItems } from "#compiler/sql/plan.ts"
import { printStatement } from "#compiler/sql/print.ts"
import { keysInOrder } from "#compiler/sql/requests.ts"
import { keyTermText } from "#compiler/sql/requests.ts"
import { scopeEscapes } from "#compiler/sql/scope.ts"
import { codebookOfStates } from "#test/support/closed/generate.ts"
import { owning } from "#test/support/policy.ts"
import {
	installationOf,
	schemaOf,
	states,
	worldGen
} from "#test/support/unit/physical/constants.fixtures.ts"
import {
	armedCondition,
	armedStatement,
	armHeld,
	armParams,
	armRows,
	armSeeks,
	type BindFeature,
	bindAims,
	bindCaseGen,
	bindFeatures,
	boundAccess,
	castChainStatement,
	castSteps,
	castWorldRead,
	catalog,
	collapsedGuardStatement,
	contextLevel,
	coreSorts,
	evaluated,
	type ExcludedCase,
	type FoldedInputCase,
	type FoldedInputFeature,
	foldedInputStatement,
	foldedTrueStatement,
	literalPointStatement,
	searchWorldRead,
	foundProbeBlock,
	excludedUnionStatement,
	type FoldedTake,
	foldedTakeStatement,
	tidDeleteStatement,
	joinedGroupsStatement,
	laterComputedKeyStatement,
	type WalkShape,
	walkShapeStatement,
	seekFilters,
	sublinkCteStatement,
	barrierReaderStatement,
	splitFilterStatement,
	orArmSearch,
	orArms,
	soughtArms,
	soughtHeld,
	soughtStatement,
	ownEqualities,
	ownEqualityPredicate,
	ownEqualityStatement,
	roundedStatement,
	taggedUnionStatement,
	emptyUnionStatement,
	falseOverDerivedStatement,
	fencedTagsStatement,
	uuidSpellings,
	type ExcludedFeature,
	excludedStatement,
	excludes,
	conditionsReading,
	type FixedCase,
	type FixedFeature,
	fixedJoinedRows,
	fixedParams,
	fixedRows,
	fixedStatement,
	fixedTables,
	type GatedCase,
	type GatedFeature,
	gatedItems,
	gatedStatement,
	type GroupColumn,
	type GroupJoin,
	groupJoins,
	type DriverRead,
	driverReads,
	afterOneRowStatement,
	type PairJoin,
	pairJoins,
	pairStatement,
	type VectorJoin,
	vectorJoins,
	vectorJoinStatement,
	type ThroughOutput,
	throughOutputs,
	throughOutputStatement,
	type ReachBound,
	type ReachCase,
	type Reached,
	reachCases,
	reachedOf,
	reachStatement,
	groupJoinStatement,
	type Valued,
	boundsBelowTen,
	existsFenced,
	holdsSetOperation,
	firstItemOf,
	itemOf,
	joinedMembers,
	keepsValue,
	keptFixed,
	placeholdersRead,
	printedTwiceOf,
	rangeAlone,
	requestsOf,
	scansOf,
	type SeekTake,
	seekTakes,
	readsAsColumn,
	readsColumn,
	readsNoRow,
	seekConditionsOf,
	seeksOf,
	readAliasesOf,
	selfEqualities,
	specified,
	statementOf,
	topJoins,
	tReadsOf,
	trueOrReading,
	type TwicePlace,
	tViewAlias,
	twiceCaseGen,
	viewedLevels,
	type WalkCase,
	walkCondition,
	walkFilters,
	walkLimitAt,
	walkParams,
	walkReads,
	walkStatement,
	worldComparisons,
	worldTAlias
} from "#test/unit/sql/bind.fixtures.ts"

/** Every read of T is bound as its level fixes it, where it stands, under the scope's one alias. */
export const everyReadIsBoundAsItsLevelFixesItWhereItStandsUnderTheScopesOneAlias =
	property.explore(steeredAt(bindCaseGen, bindAims), {
		needs: {},
		situations: bindFeatures,
		check: (_, c: Case<BindFeature>) => (drawn) =>
			Effect.sync(() => {
				if (drawn.place.kind === "ordered" && drawn.place.order === "d") {
					assert.throws(
						() => bindSelect(statementOf(drawn), new AdviceScope(), catalog),
						(e) =>
							Str.includes("in an order of d, which no B-tree column of its table holds")(
								String(e)
							),
						"a probe of T's group in an order of d, which no B-tree holds, is an internal compiler error"
					)
					c.note("a probe in an order no B-tree holds, an internal compiler error")
					return
				}
				const bound = bindSelect(statementOf(drawn), new AdviceScope(), catalog)
				if (drawn.place.kind === "ordered") {
					const requests = Arr.filter(planRequests(bound.plan), (r) => r.relation === "T")
					assert.deepEqual(
						Arr.map(requests, (r) => ({
							use: r.use,
							keys: Arr.map(keysInOrder(r.keys), (k) => keyTermText(k.column)),
							fixed: r.keys.equality.length
						})),
						[{ use: "take seek", keys: ["b", "a"], fixed: 1 }],
						"T's group at b probed in its order of a is an ordered seek of b then a, which an index holding a after b serves"
					)
					c.note(
						drawn.place.how === "last"
							? "a probe of a group's last row, an ordered seek of its group then its order"
							: "a probe of a group in its order, an ordered seek of its group then its order"
					)
					return
				}
				if (drawn.place.kind === "vector") {
					const requests = Arr.filter(planRequests(bound.plan), (r) => r.relation === "T")
					assert.deepEqual(
						Arr.map(requests, (r) => ({
							use: r.use,
							keys: Arr.map(keysInOrder(r.keys), (k) => keyTermText(k.column)),
							fixed: r.keys.equality.length
						})),
						[{ use: "take seek", keys: ["b", "v", "a"], fixed: 1 }],
						"T's group at b and v probed in an order of a, or of v then a, is an ordered seek of b then v then a: v's `=` fixes no order past it, so the index orders by it after b"
					)
					const [, vAt, aAt] =
						regex(' ORDER BY "(\\w+)"\\."v", "(\\w+)"\\."a"\\)').exec(
							printStatement(bound.statement)
						) ?? []
					assert.ok(
						vAt !== undefined && vAt === aAt,
						"the probe's ORDER BY is led by v, of one value in its every row, so the index's order of v then a is the ORDER BY's"
					)
					c.note(
						drawn.place.ordered
							? "a probe at a vector in an order of it, an ordered seek of its group's other columns then its order"
							: "a probe at a vector in an order past it, its ORDER BY led by the vector, whose `=` fixes no order"
					)
					return
				}
				if (drawn.place.kind === "context") {
					const { source, levels } = contextLevel(bound.statement, bound.plan)
					const inner = Option.match(source, { onNone: () => "none", onSome: (s) => s.inner })
					assert.ok(
						inner !== "m" &&
							Str.startsWith("r")(inner) &&
							Arr.length(levels) === 1 &&
							Arr.every(levels, (aliases) => aliases.length === 1 && aliases[0] === inner),
						`the context's claims row is ${inner}, the scope's, the one item of the level its alias names (${Formatter.format(levels)})`
					)
					c.note("a context source's row named by the scope, its level's one item")
					return
				}
				if (drawn.place.kind === "hashed") {
					const [read] = Arr.flatMap(bound.plan.levels, (level) =>
						level.name.kind === "top" ? scannedItems(level) : []
					)
					const request = read?.scan.kind === "index" ? read.scan.index : undefined
					const access = boundAccess(bound.statement)
					assert.deepEqual(
						{
							use: request?.use,
							keys: Arr.map(request === undefined ? [] : keysInOrder(request.keys), (k) =>
								keyTermText(k.column)
							),
							access: access?.kind,
							row: access?.kind === "row" ? [...access.columns] : []
						},
						drawn.place.both
							? { use: "row equality", keys: ["p", "q"], access: "row", row: ["p", "q"] }
							: { use: "equality lookup", keys: ["p"], access: "seek", row: [] },
						"U's byte strings bound together are one equality of their row, read through the hash index over it; one alone an equality lookup"
					)
					c.note(
						drawn.place.both
							? "byte strings bound together, one equality of their row"
							: "one byte string bound alone, an equality lookup"
					)
					return
				}
				if (drawn.place.kind === "world") {
					const { top } = viewedLevels(bound.plan)
					const [reference, ...beside] = top
					const inner = Arr.flatMap(bound.plan.levels, (level) =>
						reference !== undefined &&
						level.name.kind === "named" &&
						level.name.name === reference.alias
							? levelItems(level)
							: []
					)
					const spec = specified(drawn)
					assert.deepEqual(
						{
							reference: reference?.scan.kind,
							beside: beside.length,
							inner: Arr.map(inner, (i) => ({
								alias: String(i.alias),
								scan:
									i.scan.kind === "index"
										? { kind: "index", probe: false, bound: [...i.scan.bound] }
										: { kind: i.scan.kind === "seq" ? "whole" : i.scan.kind }
							}))
						},
						{
							reference: "rows",
							beside: 0,
							inner: [
								{
									alias: worldTAlias(),
									scan:
										spec.kind === "index"
											? { kind: "index", probe: false, bound: [...spec.bound] }
											: { kind: spec.kind }
								}
							]
						},
						"a read of T's world view plans its body under the reference's alias, T named as its body names it"
					)
					c.note(
						drawn.place.leaky
							? "a world view's read whose qual its barrier keeps out"
							: "a world view's read planned under its body's aliases, the reader's qual pushed past its barrier"
					)
					return
				}
				if (drawn.place.kind === "viewed") {
					const { top, named } = viewedLevels(bound.plan)
					const [first, ...rest] = top
					const spec = specified(drawn)
					assert.deepEqual(
						first === undefined
							? undefined
							: {
									alias: first.alias,
									scan:
										first.scan.kind === "index"
											? { kind: "index", probe: false, bound: [...first.scan.bound] }
											: { kind: first.scan.kind === "seq" ? "whole" : first.scan.kind }
								},
						{
							alias: tViewAlias,
							scan:
								spec.kind === "index"
									? { kind: "index", probe: false, bound: [...spec.bound] }
									: { kind: spec.kind }
						},
						"T's read through its whole view is planned under its body's alias, bound as T's"
					)
					c.note("a whole view's read named by its body's alias")
					if (spec.kind === "whole" && Arr.contains(drawn.fixed, "f")) {
						c.note("a whole read of few values alone")
					}
					if (drawn.place.reads === 2) {
						assert.ok(
							rest.length === 1 &&
								Arr.every(rest, (i) => i.alias !== tViewAlias && i.scan.kind === "rows") &&
								Arr.some(named, (aliases) => aliases[0] === tViewAlias && aliases.length === 1),
							"the second read of T's whole view at its level is a level of its own, T planned there under its body's alias"
						)
						c.note("a whole view read twice at one level, the second a level of its own")
					}
					return
				}
				const [read, ...others] = tReadsOf(bound.statement)
				if (read === undefined || others.length > 0) {
					assert.fail("the bound statement reads T once")
				}
				const item = Option.getOrUndefined(itemOf(bound.plan, read.alias))
				if (item === undefined) {
					assert.fail(`the plan names T's read ${read.alias}`)
				}
				const spec = specified(drawn)
				const scan = item.scan
				assert.deepEqual(
					scan.kind === "index"
						? { kind: "index", probe: read.probe, bound: [...scan.bound] }
						: { kind: scan.kind === "seq" ? "whole" : scan.kind },
					spec.kind === "index"
						? { kind: "index", probe: spec.probe, bound: [...spec.bound] }
						: spec,
					"T's read is bound as the specification says"
				)
				const aliases = Arr.map(Arr.flatMap(bound.plan.levels, scannedItems), (i) => i.alias)
				assertThat(aliases, setOf(Arr.dedupe(aliases)), "every alias the plan names is named once")
				for (const a of aliases) {
					assert.ok(
						Str.startsWith("r")(a) && Number.isInteger(Number(Str.slice(1)(a))),
						`the plan's alias ${a} is the scope's`
					)
				}
				const held = Arr.filter(drawn.fixed, (f) => f !== "d")
				const conditions = seekConditionsOf(bound.statement)
				assert.deepEqual(
					[...Arr.dedupe(conditions)],
					[...conditions],
					"a conjunct stated twice binds T's seek once, never an index condition and a filter of one column"
				)
				switch (drawn.place.kind) {
					case "exists": {
						const top = Arr.flatMap(bound.plan.levels, (level) =>
							level.kind === "joins" && level.name.kind === "top" ? [level] : []
						)
						const joined = Arr.flatMap(top, (level) =>
							Arr.map(joinedMembers(level.problem), (j) => j.join)
						)
						if (drawn.place.pinned) {
							assert.deepEqual(
								joined,
								["nestedLoop"],
								"the NOT EXISTS whose equality's level side S's key is fixed at the level is an anti join PostgreSQL pairs by nothing, its clause thrown back as TRUE (equivclass.c reconsider_outer_join_clauses), so its set joins by a nested loop"
							)
							c.note("a NOT EXISTS whose level side its level fixes, anti-joined by a nested loop")
						} else if (drawn.place.not) {
							assert.deepEqual(
								joined,
								["hash"],
								"the NOT EXISTS of a set is an anti join of the level, its set hashed after S"
							)
							c.note("a NOT EXISTS of a set PostgreSQL anti-joins, hashed after its level's items")
						} else {
							assert.ok(
								joined.length === 0 && existsFenced(bound.statement),
								"the EXISTS of a set reads it through one fenced item, a subplan PostgreSQL makes no join of"
							)
							c.note("an EXISTS of a set read through a fenced item, a subplan")
						}
						if (drawn.place.over === "values") {
							assert.ok(
								Str.includes(" OFFSET 0) AS ")(printStatement(bound.statement)),
								"the VALUES list is fenced, planned apart under its alias"
							)
							c.note("a VALUES list fenced, planned apart under its alias")
						}
						break
					}
					case "fenced": {
						const joins = topJoins(bound.statement, bound.plan)
						assert.deepEqual(
							joins,
							{ lateral: [true], where: false, hashed: false },
							"the level's conjunct over T's fenced rows and S moves beneath the fence, binding T there"
						)
						c.note("a reader's conjunct moved beneath a fence, binding the read there")
						break
					}
					case "fixed through": {
						if (Arr.contains(drawn.fixed, "a")) {
							assert.deepEqual(
								boundsBelowTen(bound.statement),
								{ top: 0, derived: 1 },
								`d's query holds d.a at S's key and at 7, so fixes it at neither: the reader's bound over d.a is d's, stated in its rows as written\n${printStatement(bound.statement)}`
							)
							c.note(
								"a reader's conjunct over a column its derived table holds at two values, stated in its rows as written"
							)
						} else {
							assert.deepEqual(
								boundsBelowTen(bound.statement),
								{ top: 1, derived: 0 },
								`the reader's bound over d.a, which d's query fixes to S's key, is S's, never a filter inside d's rows\n${printStatement(bound.statement)}`
							)
							c.note(
								"a reader's conjunct over a column its derived table fixes, placed where the value is"
							)
						}
						if (drawn.place.reader === "key") {
							assert.equal(
								selfEqualities(bound.statement),
								0,
								`the reader's d.a = s.k, which d's query fixes d.a at, reads s.k = s.k at d.a's value, a fix restated, stated nowhere\n${printStatement(bound.statement)}`
							)
							if (!Arr.contains(drawn.fixed, "a")) {
								c.note(
									"a reader's equality restating the value its derived table fixes a column at, stated nowhere"
								)
							}
						}
						break
					}
					case "union": {
						const appends = Arr.flatMap(bound.plan.levels, (level) =>
							level.kind === "append" ? [level] : []
						)
						const topItems = Arr.flatMap(bound.plan.levels, (level) =>
							level.kind === "joins" && level.name.kind === "top"
								? [[firstItemOf(level.problem).alias, ...Arr.map(level.appended, (i) => i.alias)]]
								: []
						)
						const members: ReadonlyArray<string> =
							drawn.place.at === "top"
								? Arr.flatMap(appends, (level) =>
										level.name.kind === "top" ? Arr.map(level.members, (i) => i.alias) : []
									)
								: Arr.flatMap(topItems, (aliases) => aliases.slice(1))
						const named = new Set<string>(
							Arr.flatMap(bound.plan.levels, (level) =>
								level.kind === "joins" && level.name.kind === "named" ? [level.name.name] : []
							)
						)
						assert.ok(
							members.length === 2 &&
								Arr.every(members, (m) => named.has(m)) &&
								(drawn.place.at === "top"
									? appends.length === 1 && topItems.length === 0
									: appends.length === 0 && topItems.length === 1),
							`each arm of the UNION ALL is one member, planned apart under its alias, of the append relation ${drawn.place.at === "top" ? "of the statement's level" : "of its reader's item"} (members ${Arr.join(members, ", ")})`
						)
						c.note(
							drawn.place.at === "top"
								? "a UNION ALL's append level, each arm's one item a member"
								: drawn.place.at === "derived"
									? "a derived UNION ALL's members appended to its reader's item"
									: "a derived UNION ALL in parentheses, its members appended to its reader's item"
						)
						if (spec.kind === "whole" && Arr.contains(held, "f")) {
							c.note("a whole read of few values alone")
						}
						break
					}
					case "top":
						if (spec.kind === "index") {
							c.note("a seek at a literal")
							if (drawn.ranged && !Arr.contains(held, "b") && !Arr.contains(held, "a")) {
								c.note("a seek's range past its bound columns")
							}
						} else if (Arr.contains(held, "f")) {
							c.note("a whole read of few values alone")
						}
						break
					case "driven":
						c.note("a probe driven by an earlier item")
						break
					case "sublink":
						c.note("a seek at an enclosing level's column")
						break
					case "nested":
						c.note(
							"a reader's conjunct moved through every arm of a fenced UNION nested in another's arm, binding the read there"
						)
						break
					case "tagged":
						c.note(
							"a reader's numeric tag excludes an arm of a derived UNION ALL, its other arm the body, T read once"
						)
						break
					case "window":
						c.note(
							drawn.place.at === "a"
								? "a seek beneath a window, at its partition"
								: "a whole read beneath a window, at no partition"
						)
						break
					case "joined": {
						const joins = topJoins(bound.statement, bound.plan)
						if (drawn.place.over === "stored" && Arr.contains(drawn.fixed, "b")) {
							assert.deepEqual(
								joins,
								{ lateral: [false], where: false, hashed: false },
								"T's groups at b = 7 fix their b, so the join's condition is S's at 7, S read at its key, the groups derived once"
							)
							c.note(
								"a reader's conjunct over a column its derived table fixes, placed where the value is"
							)
						} else if (drawn.place.over === "stored" && Arr.contains(drawn.fixed, "a")) {
							assert.deepEqual(
								joins,
								{ lateral: [true], where: false, hashed: false },
								"T's groups at a = 7 read T at its key a, so they are read per row of S at it and b, the join's condition their read's binding"
							)
							c.note("a derived table read per earlier row at its stored read's key")
						} else {
							assert.deepEqual(
								joins,
								{ lateral: [false], where: true, hashed: true },
								"the groups of T's rows are derived once, joined to S by a hash at a condition their level keeps: b, which they group by, is no key of T"
							)
							c.note(
								drawn.place.over === "stored"
									? "a derived table over a stored read that no key of it binds, joined to an earlier item by a hash"
									: "a derived table joined to an earlier item by a hash"
							)
						}
						break
					}
				}
				if (Arr.contains(held, "v")) {
					c.note("an extension's equality bound")
				}
				if (Arr.contains(drawn.fixed, "d")) {
					c.note("a column no B-tree holds left a filter")
				}
			}),
		oracle: { kind: "specification", name: "the binding rules" },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					"\t\tconst hoisted = innerHoisted(this.#fixedLevel(entries, where, beside), where)\n",
				replacement: "\t\tconst hoisted = innerHoisted(entries, where)\n",
				why: "A reader's conjunct over a column its derived table fixes is pushed into the derived table, a filter over the column its binding fixes: page-keys' email window, the page's bound `number <= $2 AND (number < $2 OR number = $2 AND status > $3)` inside the probe of assignment at (child, number) = r86's, read in the filter of assignment_pk's index scan of the number it binds (Law 2)."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\t\tif (fixed !== c && restatesFix(r)) {\n",
				replacement: "\t\t\tif (false) {\n",
				why: "A reader's equality restating the value its derived table fixes a column at stays a condition: the README's topModels read `r9.c30 = r8.c11`, r9's c30 its LATERAL query fixes at r8.c11, as `r8.c11 = r8.c11`, a filter of r8 true of every row r9 joins, stated beside the fix that makes it so."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					"\t\t\t).some(\n\t\t\t\t([i, o]) => readsWithin(read(i), inner) && readsWithin(read(o), outer) && !fixedSide(o)\n",
				replacement:
					"\t\t\t).some(\n\t\t\t\t([i, o]) => readsWithin(read(i), inner) && readsWithin(read(o), outer)\n",
				why: "An outer join's equality keys a hash where its outer side's class holds a fixed value: PostgreSQL throws the clause back as TRUE (equivclass.c reconsider_outer_join_clauses), so page-keys' dashboardJoined window carried HASH_JOIN(r15@r10), the NOT EXISTS over (VALUES (10)) at r12.c55 beside r12.c55 = 7, which PostgreSQL could not plan (Law 1: matched, failed, its Nested Loop disabled)."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\t? pulledUnion(q.body)\n",
				replacement: "\t\t? false\n",
				why: "A derived UNION ALL in parentheses is bound as a level of its own, an append level named by the derived table's alias, where PostgreSQL's parser reads the parentheses as the UNION ALL itself and pulls its members up into the reader's level: serving's read of A's boolean key beside Task's range carried NO_GATHER(r3@r2), PostgreSQL planning NO_GATHER(r3@r1)."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\t\trs.length > 0 &&\n",
				replacement: "\t\t\trs.length > 99 &&\n",
				why: "Byte strings bound together are bound one equality each, which no index serves: the index engine refuses the lookup, where the binding states one equality of their row that a hash index over it serves."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: '\t\tif (c.kind !== "exists" || !c.not) {\n',
				replacement: '\t\tif (c.kind !== "exists" || c.not) {\n',
				why: "A NOT EXISTS PostgreSQL makes an anti join of its level names no item there: its set is joined by a hash the advice carries no JOIN_ORDER or HASH_JOIN of (LAWS' Law 1 on existence-witness's fold by count, JOIN_ORDER(v1 r6), HASH_JOIN(r6))."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					"\t\t\tthis.#joinedBy(q, env) === undefined\n\t\t\t\t? this.sublink(q, env)\n\t\t\t\t: this.query(wrapper(q, false, this.#fence), env, undefined)\n",
				replacement: "\t\t\tthis.sublink(q, env)\n",
				why: "An EXISTS of a set correlated in its WHERE is left as written: PostgreSQL makes it a semi join of the level, whose order, method and unique form no advice carries."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					'\tif (q.with.kind !== "none" || q.offset.kind !== "none" || q.limit.kind !== "all") {\n',
				replacement:
					'\tif (q.with.kind !== "none" || q.offset.kind !== "none" || q.fence !== "none" || q.limit.kind !== "all") {\n',
				why: "A level's conjunct over a fenced LATERAL derived table and an item before it stays the join's condition: its derived read is unbound beneath the fence, and the join reads the bound column of the item before it in its condition (LAWS' Law 2 on cross-step, v1@r11.path)."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: '\t\t\t\t"take seek"\n',
				replacement: '\t\t\t\t"join key"\n',
				why: "A probe of a group in its order, or of its last row, asks for a lookup of its group and order columns, each fixed by equality in any order, which an index of its order first and its group after serves: read through it, the probe reads every row of its group and sorts them for each row it is driven by, as replace-cost's counted family read its tags' last index for each tag it appended (10,300, 40,600 and 161,200 rows at 100, 200 and 400 tags, lane REDS5's diagnosis at main 83aaa65f), where the ordered seek reads one row."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\tconst leading = unfixing.filter((c) => !begun.some((o) => o.column === c))\n",
				replacement: "\tconst leading = unfixing.filter(() => false)\n",
				why: "A vector's `=` leads no order: T's group at b and v probed in an order of a asks an ordered seek of b then a, which no index of v serves in that order, PostgreSQL reading v's order before a's and sorting above it for each driving row (serving's ordered probe of a vector's group at main 7c0c7d80)."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\t\treturn concatNonEmpty(index?.leading ?? [], order)\n",
				replacement: "\t\t\treturn order\n",
				why: "A probe's ORDER BY is not led by its vector: its index orders by b, v then a, and its ORDER BY of a alone is no order of it, a Sort above the index for each driving row."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\t\tif (!isDefinedEach(arms)) {\n",
				replacement: "\t\t\tif (true) {\n",
				why: "A reader's conjunct over a set operation is pushed into none of its arms: a fenced UNION nested in another's arm reads its stored rows whole, as rule-whole's reach of a region's roots read every node of every document for each write's judgement (10,017 rows at 2,500 documents, 20,017 at 5,000; INDEX_SCAN(node_ix_kind) and SEQ_SCAN where the region's document binds the read)."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: '\ttype.name === "numeric"\n\t\t? {\n\t\t\t\tcarrier: "numeric",',
				replacement: '\tfalse\n\t\t? {\n\t\t\t\tcarrier: "numeric",',
				why: "A numeric cast left unfolded: the reader's tag, 1::numeric, and each arm's are constants the binding reads no value of, so the tag is pushed into no arm, the arm tagged 2 stays in the derived UNION ALL beside the arm tagged 1, and T is read twice, where PostgreSQL proves the arm tagged 2 empty and plans no read of it."
			},
			{
				file: "packages/engine/src/sql/print.ts",
				original:
					"\t\t\treturn plannedApart(printValuesRows(item.rows), item.alias, item.columns)\n",
				replacement:
					'\t\t\treturn "(" + printValuesRows(item.rows) + ") AS " + quoteIdent(item.alias) + "(" + printIdentList(item.columns) + ")"\n',
				why: "A VALUES list in FROM unfenced: PostgreSQL pulls it up into its level as `*VALUES*`, which no advice names, and the join order naming its alias is partially matched (LAWS' Law 1 on ready-keys' guard, JOIN_ORDER(v4@r22 r24@r22))."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: '\t\t\t\t\ttext.op === "UNION ALL" &&\n\t\t\t\t\tname !== undefined &&\n',
				replacement: "\t\t\t\t\tname === undefined &&\n\t\t\t\t\tname !== undefined &&\n",
				why: "A UNION ALL's query names no append level: PostgreSQL flattens it into an append relation of its arms' items, whose NO_GATHER no advice carries (LAWS' Law 1 on cross-step's and held-scope's served reads, NO_GATHER(r3), NO_GATHER(r5))."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\t\tappended: bound.items\n",
				replacement: "\t\t\tappended: []\n",
				why: "A derived UNION ALL PostgreSQL pulls up into its reader's level carries no member: each arm's item is planned in the reader's append relation, unadvised."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\tconst first = levelsAt(view.ordinal)\n",
				replacement: "\t\tconst first = levelsAt(view.ordinal + 1)\n",
				why: "A world view's body planned under another view's scope: its reads are named by aliases its installed body does not hold, and the advice of a read of it names no relation PostgreSQL plans."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\tconst query: OperandSelect = namedQuery(view.prepared, view.columns)\n",
				replacement: "\t\tconst query: OperandSelect = view.prepared\n",
				why: "A reader's qual is pushed into a world view's body by the body's own output names, not the view's: a qual of a view column its definition names otherwise finds no output, stays above the barrier PostgreSQL pushes it past, and the body is planned whole where PostgreSQL reads its table at the key."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\t\t\t!passesBarrier(c, written, view.leaky) ||\n",
				replacement: "\t\t\t\ttrue ||\n",
				why: "No reader's qual passes a world view's barrier: the body is planned whole where PostgreSQL pushes the leakproof equality in and reads its table at the key, so the carried scan is not the one PostgreSQL runs."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\tpasses &&= table !== written || !leaky.has(column)\n",
				replacement: "\t\tpasses &&= true\n",
				why: "A qual of a leaky column pushed past a world view's barrier, which PostgreSQL keeps above it: the body's table is planned at a key PostgreSQL never binds."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\t\t\tconst inner = this.#alias(source.inner)\n",
				replacement: "\t\t\t\tconst inner = source.inner\n",
				why: "A context source's claims row keeps the name its lowering wrote, `m` in every statement, which no scope minted: two contexts' rows in one scope share it, and the advice names neither (ready-keys' Law 1)."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					"\t\t\titem: { alias: stored === undefined ? alias : itemAlias(stored, alias), scan: bound.scan },\n",
				replacement: "\t\t\titem: { alias, scan: bound.scan },\n",
				why: "A read through a whole view planned under the reference's alias, which PostgreSQL names no relation by once it flattens the view: the advice's scan of it matches nothing, and the table is planned by cost (LAWS' Law 1 on cross-step's served read: no scan atom for any of its four view reads)."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: '\t\tif (stored?.kind !== "view" || !viewed.has(stored.view.alias)) {\n',
				replacement: "\t\tif (true) {\n",
				why: "A whole view read twice at one level is read there twice: PostgreSQL plans its table under one alias twice, an occurrence it numbers, and the advice names both reads by one target."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\t\tsource.lateral !== false\n\t\t\t\t? source.lateral\n",
				replacement: "\t\t\ttrue\n\t\t\t\t? true\n",
				why: "A set join's condition pushed into the derived table it joins, which then reads a CTE's rows again at each row of S: the groups are LATERAL and joined by no hash, as read-once's CTE scan ran 52 times for 1,800 rows each."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					"\t\t\t[...owned.map((b) => b.conjunct), ...(ownRange?.conjuncts ?? [])].some(drives)\n",
				replacement:
					'\t\t\t[...owned.filter((b) => b.op === "in").map((b) => b.conjunct), ...(ownRange?.conjuncts ?? [])].some(drives)\n',
				why: "A read bound to a column of an item before it is read as a seek of its fixed columns or whole, a join filter where PostgreSQL could read its index at each row before it."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: '\tif (c.kind === "binary" && c.op === "=") {\n',
				replacement: '\tif (c.kind === "binary" && c.op === "=" && c.schema === undefined) {\n',
				why: "An equality through an extension's operator binds nothing: a read of T at its vector v is read without it, an index of the other columns alone."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\treturn d !== undefined && d.depth < env.depth\n",
				replacement: "\t\treturn false\n",
				why: "An enclosing level's column fixes nothing: the probe beneath S's EXISTS reads T whole at each row of S, where its key is fixed."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\t\t!windows.every((w) => w.includes(text(t.expr)))\n",
				replacement: "\t\t\twindows.length > 0\n",
				why: "No reader's equality enters a query that calls a window function: an attachment's take per partition, read at its parent's partition, reads T whole."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\t\t!windows.every((w) => w.includes(text(t.expr)))\n",
				replacement: "\t\t\tfalse\n",
				why: "A reader's equality of a column no window partitions by is pushed beneath the window, which then numbers the rows of a cut partition: the read's results change."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\tif (ranged !== undefined) {\n",
				replacement: "\t\tif (ranged === undefined && ranged !== undefined) {\n",
				why: "A read's range is left a filter: the read is a seek of its bound columns alone, reading every row at them, or whole where it binds none, where its range bounds them."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					"\t\treturn b !== undefined && btreeColumn(table, b.column) !== undefined ? [b] : []\n",
				replacement: "\t\treturn b !== undefined ? [b] : []\n",
				why: "An equality of a column no B-tree holds is bound: the read asks an index of a column no B-tree keys, an internal compiler error of the binding's."
			}
		]
	})

/** How S is joined to T's groups (`groupJoins`), as a situation. */
const groupJoinSituation = (by: GroupColumn, first: GroupJoin) =>
	by === "a"
		? first === "grouped"
			? "T's key bound, the conjunct at it stated first"
			: "T's key bound, the conjunct at it stated after one of few values"
		: "an index of no key bound, whatever the order"

/**
 * A derived table is read per row of an item before it exactly where the conjuncts joining them, pushed in, bind a whole
 * unique key of a stored read of its query (sql/bind.ts Binder derivedEntry, `#reaches` at `key`): then it reads one row at most
 * at each, and takes every conjunct joining them, whatever order its level states them in, the table deciding LATERAL
 * once over every conjunct before any is pushed; else it is derived once and joined by a hash at them, none pushed in.
 * An index that merely matches the conjuncts proves no bound on the rows each read reaches, which a nested loop
 * multiplies by the rows before it. Over S joined to T's groups by a or b and f at g.<a or b> = s.k and g.f = s.w, f of
 * few values, in each order: grouped by a, T's key, the groups LATERAL, the level's WHERE empty, T's one read a key
 * lookup at a and f; grouped by b, of many values but no key of T, the groups derived once, the level's WHERE keeping
 * both conjuncts, joined by a hash. Serving's fuzz-c7b1 read of an attachment's chain made a derived table LATERAL at a
 * pushed equality an index of a roster's codes matched, 4,444 rows a read for each of 13,333 parents; serving's read of
 * ToRegproc beside Ivf (lane S-PUSH, main 97f9b424) had left a conjunct the level's beside a table read per row anyway.
 *
 * Its budget is the runner's: a property whose cases changed, with no suite before it to carry a count from.
 */
export const aDerivedTableIsReadPerRowExactlyWhereTheConjunctsJoiningItBindAKeyOfItsStoredRead =
	property.exhaust(
		finite((source) => source.draw(element(groupJoins))),
		{
			needs: {},
			situations: [
				"T's key bound, the conjunct at it stated first",
				"T's key bound, the conjunct at it stated after one of few values",
				"an index of no key bound, whatever the order"
			],
			check:
				(_, c: Case<ReturnType<typeof groupJoinSituation>>) =>
				({ by, order }) =>
					Effect.sync(() => {
						c.note(groupJoinSituation(by, order[0] ?? "grouped"))
						const bound = bindSelect(groupJoinStatement(by, order), new AdviceScope(), catalog)
						const text = printStatement(bound.statement)
						const requests = Arr.map(
							Arr.filter(planRequests(bound.plan), (r) => r.relation === "T"),
							(r) => Arr.map(keysInOrder(r.keys), (k) => keyTermText(k.column))
						)
						if (by === "a") {
							assert.deepEqual(
								topJoins(bound.statement, bound.plan),
								{ lateral: [true], where: false, hashed: false },
								`T's groups are read per row of S at T's key, each conjunct joining them pushed in\n${text}`
							)
							assert.deepEqual(
								requests,
								[["a", "f"]],
								`T's one read is a lookup at its key a and at f, the values of S's row\n${text}`
							)
						} else {
							assert.deepEqual(
								topJoins(bound.statement, bound.plan),
								{ lateral: [false], where: true, hashed: true },
								`T's groups are derived once and joined to S by a hash at both conjuncts\n${text}`
							)
							assert.deepEqual(requests, [], `T is read whole, once\n${text}`)
						}
					}),
			oracle: { kind: "specification", name: "the binding rules" },
			box: "S joined to T's groups by a or b and f at both, in each order",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/sql/bind.ts",
					original: '\t\t\t\t\t(driving === "one" ||\n',
					replacement: "\t\t\t\t\t(true ||\n",
					why: "A derived table read per row wherever a conjunct joining it pushes in: S joined to T's groups by b at g.b = s.k reads the groups again at each row of S, every row of T at b each time, where they are derived once and joined by a hash (fuzz-c7b1's 13,333 parents times 4,444 rows)."
				},
				{
					file: "packages/engine/src/sql/bind.ts",
					original: '\t\t\t(at === "many" || [...reached.values()].includes("key"))\n',
					replacement: "\t\t\ttrue\n",
					why: "Any bound column keys a derived table's read: T's groups by b, read at b alone, are read per row of S, where no key of T bounds the rows each read reaches."
				},
				{
					file: "packages/engine/src/sql/bind.ts",
					original:
						"\t\tconst { query, pushed } = lateral === false ? pushing(() => false) : perRow\n",
					replacement: "\t\tconst { query, pushed } = perRow\n",
					why: "The conjuncts tried for a LATERAL that binds no key stay pushed into a table derived once: its query reads S's columns it cannot see, the level joining the groups by no condition."
				}
			]
		}
	)

/**
 * A reader's equality of an output its derived table's query fixes at an earlier entry's column is read through that
 * fix, the earlier entry's equality, never a second value of the output that leaves both unfixed (sql/bind.ts
 * equalityFixes, the `fixed` facts before the conjuncts): over d, T's groups by b, and l, T's rows at d.b behind a
 * fence, the level equating l.b with `$1` or 7, d's read of T is a seek at b, the value its level fixes, as l's is.
 * plan-bounds' where-reach read5 (S-LOWER2) read M0's groups at k_0 alone beneath a LATERAL whose doc its reader
 * equated with the row in hand's, every group of k_0 for each row, where doc bound the read.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const aReadersEqualityOfAnOutputItsDerivedTableFixesBindsTheEntryItIsFixedAt =
	property.exhaust(
		finite((source) => source.draw(element(throughOutputs))),
		{
			needs: {},
			situations: ["placeholder", "literal"],
			check: (_, c: Case<ThroughOutput>) => (value) =>
				Effect.sync(() => {
					c.note(value)
					const bound = bindSelect(throughOutputStatement(value), new AdviceScope(), catalog)
					assert.deepEqual(
						requestsOf(bound.plan),
						["T equality lookup b fixed 1", "T equality lookup b fixed 1"],
						`d's read of T and l's are each a seek at b, the value the level fixes\n${printStatement(bound.statement)}`
					)
				}),
			oracle: { kind: "specification", name: "the binding rules" },
			box: "T's rows at its groups' b, the reader fixing their b at a placeholder or a literal",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/sql/bind.ts",
					original: "\t\t\t\tfixed.get(ref.table)?.has(ref.column) === true\n",
					replacement: "\t\t\t\tfalse\n",
					why: "A reader's equality of an output its derived table fixes is a second value of it: l.b fixed at d.b and at $1 is fixed at neither, the equality pushed into l alone and d's groups read every row of T."
				}
			]
		}
	)

/**
 * A set join pairs its sides by a hash only at an equality a hash class serves (sql/bind.ts Binder `#hashes`,
 * levelJoins' hash classes), and a derived table whose conjuncts joining it to an earlier item no hash class serves is
 * read per row at them, LATERAL, since no set join could pair them: T's rows joined to T's groups by v, a vector,
 * through pgvector's `=`, which a B-tree orders and no hash class serves, read the groups at each row's v, never derived
 * once and hashed. Serving's kept token 8 (read6, Rel1x0's attachment at its vector field0) failed its advised
 * HASH_JOIN over the vector class once S-ATTACH's whole arm (17471421) and the LATERAL rule (58614ef9) met: PostgreSQL
 * kept no hash clause, its Nested Loop disabled.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const aSetJoinHashesOnlyAnEqualityAHashClassServes = property.exhaust(
	finite((source) => source.draw(element(vectorJoins))),
	{
		needs: {},
		situations: ["groups", "scans", "money"],
		check: (_, c: Case<VectorJoin>) => (join) =>
			Effect.sync(() => {
				c.note(join)
				const bound = bindSelect(vectorJoinStatement(join), new AdviceScope(), catalog)
				assert.deepEqual(
					topJoins(bound.statement, bound.plan),
					join === "groups"
						? { lateral: [true], where: false, hashed: false }
						: { lateral: [], where: true, hashed: false },
					`no hash pairs a vector or a money: the groups read per row of T at v, the CTE's scans joined by no hash\n${printStatement(bound.statement)}`
				)
			}),
		oracle: { kind: "specification", name: "the binding rules" },
		box: "T's rows joined to T's groups by its vector v, and two scans of a CTE of its vectors, or of its money m, joined by them",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					'e.kind === "column" ? this.#boundTypes.get(boundKey(e)) : this.#uncast.typing.typedAt(e)',
				replacement: "this.#uncast.typing.typedAt(e)",
				why: "A bound clause typed by the written typing: two scans of T's money read at the aliases the binding minted are typed by no column, judged hashed, and advised a HASH_JOIN money's `=` never takes."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					'\t\t\t\t\t\tthis.#reaches(perRow.query, driving === "sought" ? "many" : "key") ||\n\t\t\t\t\t\t!joining.some(this.#hashes))\n',
				replacement:
					'\t\t\t\t\t\tthis.#reaches(perRow.query, driving === "sought" ? "many" : "key"))\n',
				why: "A derived table no hash could join is derived once and joined as a set: T's groups by v are hashed at pgvector's `=`, which no hash class serves, a HASH_JOIN PostgreSQL fails (serving's kept token 8)."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\tconst hashClasses = levelClasses(innerClauses.filter(hashes), items)\n",
				replacement: "\tconst hashClasses = levelClasses(innerClauses, items)\n",
				why: "Every class a hash join's: two scans of T's vectors joined at pgvector's `=` are advised a HASH_JOIN no hash class serves."
			}
		]
	}
)

/**
 * How the specification reaches a case's read (ReachCase): equalities of a roster's code or a boolean alone reach a
 * share of the table no fact bounds, no access path, so the read is whole, a set join's where an earlier item drives
 * it; equalities holding a key whole reach one row, a key lookup or a key probe, whatever their columns' types; and
 * equalities binding a column of many values, a seek or a probe at them.
 */
const reachSpecified = (c: ReachCase): Reached => {
	const driven = c.by === "driven"
	const use = driven ? "join key" : "equality lookup"
	const requests: Readonly<Record<ReachBound, ReadonlyArray<string>>> = {
		few: [],
		many: [`T ${use} b,f fixed 2`],
		key: ["T key lookup a,f fixed 2"],
		fewKey: ["Q key lookup c fixed 1"]
	}
	return { probe: driven && c.bound !== "few", requests: requests[c.bound] }
}

/** A case's situation: how its read is bound and by what. */
const reachSituation = (c: ReachCase) => `${c.bound} bound ${c.by}` as const

/**
 * A read's equalities reach its rows by one judgement of its declared facts, whether its level fixes their values or an
 * earlier item's row drives them (sql/bind.ts reachOf, Binder `#oneAccess` and `tableEntry`): a unique key held whole
 * reaches one row, a key lookup or a key probe, whatever its columns' types; a column of many values a share no fact
 * bounds below the table, a seek or a probe at them; columns of few values alone (a closed id's code, a boolean:
 * ir/scalar.ts fewValued) a share as large as a code's, no access path, so the read is whole, and joined by a hash at
 * the equality an earlier item drives. Over T(a, b, f) keyed by a, f of few values, and Q(c, x) keyed by c, a code,
 * read beside S at S's columns or at literals: T at f, at b and f, at a and f, and Q at c. Serving's fuzz-c7b1 read
 * probed OnPs at its GinCompareJsonb alone, a roster's code, 4,444 rows a probe for each of 13,333 parents, where #oneAccess
 * read the same table whole at a literal of that code; and #oneAccess read Q at its whole key c whole, a key it held but
 * no column of many values.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const aReadsEqualitiesReachItsRowsByOneJudgementWhetherFixedOrDriven = property.exhaust(
	finite((source) => source.draw(element(reachCases))),
	{
		needs: {},
		situations: [
			"few bound driven",
			"many bound driven",
			"key bound driven",
			"fewKey bound driven",
			"few bound fixed",
			"many bound fixed",
			"key bound fixed",
			"fewKey bound fixed"
		],
		check: (_, c: Case<ReturnType<typeof reachSituation>>) => (drawn) =>
			Effect.sync(() => {
				c.note(reachSituation(drawn))
				const bound = bindSelect(reachStatement(drawn), new AdviceScope(), catalog)
				assert.deepEqual(
					reachedOf(bound),
					reachSpecified(drawn),
					`the read reaches its rows as its declared facts bound them\n${printStatement(bound.statement)}`
				)
			}),
		oracle: { kind: "specification", name: "the binding rules" },
		box: "T at f, b and f, a and f, and Q at its key c, each driven by S or at literals",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					'\t\t\t(ownRange !== undefined || reachOf(table, columnsOf(owned)) !== "few") &&\n',
				replacement: "\t\t\ttrue &&\n",
				why: "A read an earlier item drives at columns of few values alone is a probe: T read at f = s.w for each row of S, a code's share of T each time, fuzz-c7b1's 13,333 probes of 4,444 rows."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: '\tholdsKey(table, new Set(bound))\n\t\t? "key"\n',
				replacement: '\tfalse\n\t\t? "key"\n',
				why: "No equalities hold a key: T at its key a and f is a seek of many rows, never a key lookup, and Q at its key c, a code alone, is read whole."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: '\t\tif (reach === "key" && b0 !== undefined) {\n',
				replacement: '\t\tif (reach === "key" && b0 === undefined) {\n',
				why: "A read its level fixes at a whole key is no key lookup: Q at its key c, of few values alone, is read whole, and T at a and f a seek of many rows."
			}
		]
	}
)

/**
 * A derived table of two stored reads is read per row of an item before it only where its reads reach each row through
 * their indexes from one anchor row (sql/bind.ts Binder `#reaches` at `key`): the first at the key the joining conjunct
 * binds, the second through an index search at the first's column, so each row before the table reads only the rows it
 * pairs; never where the second is read at a roster's code alone, a share of T no search bounds, again for each row
 * before the table. Over S joined at g.a = s.k to two reads of T, t at its key a and u at a or at b by t's b, or at f by
 * t's f: LATERAL where u is keyed or sought at b, derived once and hashed where it is read at f. S-ATTACH's grouped
 * whole-arm child bound at one read's key beside a second read at a column of few values (fuzz-c7b1's second OnPs, at
 * gin) is no read per row; serving's membership beside an Allen read (allenBesideMembership), its second read reached
 * through the GiST index at the first's range, is.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const aDerivedTableOfTwoReadsIsReadPerRowOnlyWhereItsReadsReachThroughIndexes =
	property.exhaust(
		finite((source) => source.draw(element(pairJoins))),
		{
			needs: {},
			situations: ["keyed", "unkeyed", "few"],
			check: (_, c: Case<PairJoin>) => (join) =>
				Effect.sync(() => {
					c.note(join)
					const bound = bindSelect(pairStatement(join), new AdviceScope(), catalog)
					assert.deepEqual(
						topJoins(bound.statement, bound.plan),
						join === "few"
							? { lateral: [false], where: true, hashed: true }
							: { lateral: [true], where: false, hashed: false },
						`the pair is read per row of S where both its reads reach one row, else derived once\n${printStatement(bound.statement)}`
					)
				}),
			oracle: { kind: "specification", name: "the binding rules" },
			box: "S joined to two reads of T, the second at its key, at a column of many values or at one of few",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/sql/bind.ts",
					original: '\t\t\t\tif (reach !== "few") {\n',
					replacement: "\t\t\t\t{\n",
					why: "A read at a roster's code alone counts as reached: u at f, a code's share of T, is read again for each row of S beside t's one row at its key."
				},
				{
					file: "packages/engine/src/sql/bind.ts",
					original: "\t\t\t[...items].every((a) => reached.has(a)) &&",
					replacement: "\t\t\t[...items].some((a) => reached.has(a)) &&",
					why: "One read at a key bounds the pair: u read at b, every row of T at t's b, is read again for each row of S."
				},
				{
					file: "packages/engine/src/sql/bind.ts",
					original: "\t\tconst fixed = fixedBy((a) => !items.has(a) || reached.has(a))\n",
					replacement: "\t\tconst fixed = fixedBy((a) => !items.has(a))\n",
					why: "No read is keyed by another's column: u at its key a by t's b, one row for each of t's, proves no bound, and the pair is derived whole where it reaches one row per row of S."
				}
			]
		}
	)

/**
 * A derived table is read per row at the conjuncts joining it to the entries before it where those entries bound the
 * work (sql/bind.ts Binder derivedEntry, EntryRows): after one row at most, a key lookup or a key probe, at once; after
 * rows an index search reached, where its query reaches them through its own indexes (`#reaches` at `many`), so its
 * work per row is the rows it pairs; never after a whole read, which pays every row already and joins by a hash. Over
 * S read at its key k = $1, at w = $1 or whole, joined to T's groups by b, no key of T: LATERAL, T sought at b, after
 * the key and after the seek; derived once and hashed after the whole read. Plan-bounds' key-reach read2 (red since
 * 58614ef9) read an Owner at its key, then M1's rows at k_0 derived whole beside it; edullm's crosswalk (S-PUSH,
 * fold-probe's derived pairs) read Supports at item = $1, then derived Supports whole, 2,400 rows, and hashed it at
 * component, a prefix of its key, where per row it read 162.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const aDerivedTableIsReadPerRowWhereTheEntriesBeforeItBoundItsWork = property.exhaust(
	finite((source) => source.draw(element(driverReads))),
	{
		needs: {},
		situations: ["key", "seek", "whole"],
		check: (_, c: Case<DriverRead>) => (driver) =>
			Effect.sync(() => {
				c.note(driver)
				const bound = bindSelect(afterOneRowStatement(driver), new AdviceScope(), catalog)
				assert.deepEqual(
					topJoins(bound.statement, bound.plan),
					driver === "whole"
						? { lateral: [false], where: true, hashed: true }
						: { lateral: [true], where: false, hashed: false },
					`the groups are read per row after S's one row, else derived once\n${printStatement(bound.statement)}`
				)
			}),
		oracle: { kind: "specification", name: "the binding rules" },
		box: "S at its key, sought at w, or whole, joined to T's groups by b",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original: '\t\t\t\t\t(driving === "one" ||\n',
				replacement: "\t\t\t\t\t(false ||\n",
				why: "A derived table after one row is derived whole: T's groups by b are read entire for S's one row at its key, where that row's w binds them."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: 'this.#reaches(perRow.query, driving === "sought" ? "many" : "key")',
				replacement: 'this.#reaches(perRow.query, "key")',
				why: "A derived table after sought rows is derived whole: T's groups by b are read entire for the rows of S at w, where each row's k binds them (the crosswalk's 2,400 rows of Supports for 162)."
			}
		]
	}
)

/**
 * Every whole view an installation creates names its table, in its body, by the alias the binding's catalog reads it
 * under (physical/ddl/roles.ts wholeView, sql/naming.ts wholeViewAlias, sql/bind.ts BindView `whole`): the
 * one name PostgreSQL plans the table under once it flattens the view into the level that reads it, so the advice a
 * read of the view carries names the relation PostgreSQL plans. Over the constants world's installations
 * (test/support/unit/physical/constants.fixtures.ts): a login whose full role, reader and tagger hold Item and Tags whole.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const everyWholeViewNamesItsTableByTheAliasTheBindingReadsItUnder = property.explore(
	worldGen,
	{
		needs: {},
		situations: ["a whole view read through its body's alias"],
		check: (_, c: Case<"a whole view read through its body's alias">) => (w) =>
			Effect.sync(() => {
				const i = installationOf(owning(schemaOf(w)), codebookOfStates(states(w)))
				for (const view of i.statements) {
					if (view.kind !== "createView" || view.barrier) {
						continue
					}
					const body = view.query.body
					const from = body.kind === "core" ? body.from : []
					const read = i.catalog.view(nameKey(view.name))
					assert.deepEqual(
						Arr.map(from, (item) => (item.kind === "table" ? item.alias : item.kind)),
						[read?.kind === "whole" ? read.alias : "no whole view the catalog reads"],
						`the whole view ${view.name.name} names its table by the alias the binding reads it under`
					)
					c.note("a whole view read through its body's alias")
				}
			}),
		oracle: {
			kind: "second-implementation",
			name: "the binding's catalog of the installation, which reads each whole view's table under its alias"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/roles.ts",
				original: "\t\t\t\t[table(source.schema, source.name, alias)],\n",
				replacement: '\t\t\t\t[table(source.schema, source.name, "r1")],\n',
				why: "A whole view's body names its table by a scope's `r1`, which PostgreSQL plans the table under once it flattens the view: every read of the view carries advice naming the view's alias, which matches no relation (LAWS' Law 1 on cross-step's served read)."
			}
		]
	}
)

/**
 * A read printed twice in one statement is an internal compiler error of its binding (sql/scope.ts, the scope walk, which
 * holds every statement as its lowering built it before print once or the binding rewrite it): a
 * statement that reads T's probe in two places, two conjuncts, two arms of a union, or a target and the order, through
 * one query object both places share is refused as a read printed twice, and the same statement with each place's own
 * probe binds, reading T once in each place, under two aliases of the scope. Law 3 by construction: a shared subtree,
 * which reads its rows twice and writes each alias in it twice, never reaches a printer (the nearest search's keyed
 * query vector, one subquery in its order and in its delivered distance; a family's recount, one NOT EXISTS in two arms
 * of its union).
 *
 * Oracle: the specification: a query body stands at one place of its statement.
 */
export const aReadPrintedTwiceInOneStatementIsAnInternalCompilerErrorOfItsBinding =
	property.exhaust(finite(twiceCaseGen), {
		needs: {},
		situations: [
			"two conjuncts",
			"two arms",
			"a target and the order",
			"shared and refused"
		] satisfies ReadonlyArray<TwicePlace | "shared and refused">,
		check: (_, c: Case<TwicePlace | "shared and refused">) => (drawn) =>
			Effect.sync(() => {
				const bind = () => bindSelect(printedTwiceOf(drawn), new AdviceScope(), catalog)
				if (drawn.shared) {
					assert.throws(
						bind,
						(e) => Str.includes("a read printed twice in one statement")(String(e)),
						`${drawn.place}: one probe read in both places is refused at its binding`
					)
					c.note("shared and refused")
					return
				}
				const bound = bind()
				const tAliases = Arr.flatMap(bound.plan.levels, (level) =>
					Arr.flatMap(levelItems(level), (item) =>
						item.scan.kind === "index" && item.scan.index.relation === "T"
							? [String(item.alias)]
							: []
					)
				)
				assert.equal(
					new Set(tAliases).size,
					2,
					`${drawn.place}: each place's own probe binds, T read once in each under an alias of its own (${Formatter.format(tAliases)})`
				)
				c.note(drawn.place)
			}),
		oracle: {
			kind: "specification",
			name: "a query body stands at one place of its statement: one read in two places is two reads, each place's own"
		},
		box: "T's probe in two conjuncts, two arms of a union, or a target and the order, shared by both places or each place's own",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/scope.ts",
				original: "\t\t\tif (this.#printed.has(core)) {\n",
				replacement: "\t\t\tif (false) {\n",
				why: "A query body met twice binds twice: one probe of T shared by two places prints twice, its rows read twice and its aliases written twice, and the binding refuses nothing."
			}
		]
	})

/**
 * A read of PostgreSQL's system catalog is planned as one (sql/plan.ts PlanScan `catalog`), alone at its level: the
 * session tables' standing and overgrowth (sql/print.ts sessionTablesStanding, sessionTableOvergrown) read pg_class, the
 * live source's slot drop pg_replication_slots, each by PostgreSQL's costs over the catalog's real statistics, which no
 * advice holds; a level joining a catalog's relation to another, a join no plan of grizzle's states, is an internal
 * compiler error. A read of any other relation the binding's catalog holds no table of is an internal compiler error
 * too: a table of grizzle's the catalog lacked was read whole whatever bound it, a sealed unit's founding table hashed
 * whole at every statement of its members' seal guards (physical/ddl/seal.ts), O(N) a statement as it grew. Over
 * pg_class read alone and read beside T, and a table of the application's schema the catalog lacks read alone.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const aReadOfTheSystemCatalogIsPlannedAsOneAloneAtItsLevel = property.exhaust(
	finite((source) => source.draw(element(["alone", "beside T", "uncatalogued"] as const))),
	{
		needs: {},
		situations: [
			"a catalog's relation read alone",
			"a catalog's relation joined to another",
			"a table the catalog lacks refused"
		],
		check:
			(
				_,
				c: Case<
					| "a catalog's relation read alone"
					| "a catalog's relation joined to another"
					| "a table the catalog lacks refused"
				>
			) =>
			(place) =>
				Effect.sync(() => {
					if (place === "uncatalogued") {
						c.note("a table the catalog lacks refused")
						const lacked = select(
							keyedSet(
								[target(col("u", "k"))],
								[table("app", "uncatalogued", "u")],
								[],
								"a read of a table the catalog lacks"
							)
						)
						assert.throws(
							() => bindSelect(lacked, new AdviceScope(), catalog),
							(e: unknown) => Str.includes("a table the catalog holds")(String(e)),
							"a read of a table of the application's schema the catalog lacks is an internal compiler error"
						)
						return
					}
					const statement = select(
						keyedSet(
							[target(col("c", "relname"))],
							place === "alone"
								? [table("pg_catalog", "pg_class", "c")]
								: [table("pg_catalog", "pg_class", "c"), table("app", "t", "t")],
							[],
							"a read of pg_class"
						)
					)
					if (place === "beside T") {
						c.note("a catalog's relation joined to another")
						assert.throws(
							() => bindSelect(statement, new AdviceScope(), catalog),
							(e: unknown) => Str.includes("system catalog")(String(e)),
							"a level joining pg_class to T is an internal compiler error"
						)
						return
					}
					c.note("a catalog's relation read alone")
					const bound = bindSelect(statement, new AdviceScope(), catalog)
					assert.deepEqual(
						Arr.flatMap(bound.plan.levels, (level) =>
							Arr.map(scannedItems(level), (i) => i.scan.kind)
						),
						["catalog"],
						"pg_class is read as a catalog's relation, the level's one item"
					)
				}),
		oracle: {
			kind: "specification",
			name: "a system catalog's relation, its schema pg_catalog's, is PostgreSQL's to plan, alone at its level"
		},
		box: "pg_class read alone and beside T, and a table of the application's schema the catalog lacks read alone",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original: '\t\t\t\t\t? { source: read({ kind: "whole" }), scan: { kind: "catalog" } }\n',
				replacement: '\t\t\t\t\t? { source: read({ kind: "whole" }), scan: { kind: "rows" } }\n',
				why: "A read of the system catalog is planned as a session table's rows: its advice holds a NO_GATHER of it, and Law 1 and the budget judge PostgreSQL's cost choice of a relation grizzle proves no plan of."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\t\t\treturn systemCatalog(source.table)\n",
				replacement: "\t\t\t\treturn true\n",
				why: "A read of a table the catalog lacks is read whole as a catalog's relation is, whatever binds it: a sealed unit's founding table hashed whole at every statement of its seal guards, the binding refusing nothing."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\tif (catalog !== undefined && bound.length + antis.length > 1) {\n",
				replacement: "\t\tif (false) {\n",
				why: "A level joins a catalog's relation to another: the join stands in a plan grizzle carries advice for, of a relation PostgreSQL chooses the plan of."
			}
		]
	}
)

/** Every assignment of `n` values over `domain`, each a list of n. */
const assignments = <V>(n: number, domain: ReadonlyArray<V>): ReadonlyArray<ReadonlyArray<V>> =>
	n === 0
		? [[]]
		: Arr.flatMap(assignments(n - 1, domain), (rest) => Arr.map(domain, (v) => [v, ...rest]))

/**
 * A read whose range its level also excludes at points reads the range minus the points, each value in one seek: a
 * level of T at `f = $1 AND b >= $2 [AND b <= $3]` and k of `b <> $n` (sql/bind.ts tableEntry, excludedPoint,
 * pointGaps) is read as the UNION ALL of k + 1 seeks, each an index range alone, no `<>` among its conditions and every
 * condition its read's index condition, a gap's bound between two points (a sublink, an InitPlan's Param) among them,
 * no filter beside it, and for every b, every f and every bound over four values and every point over them and NULL,
 * equal points among them, a row of T is in exactly one seek where its f is $1, its b in the range and at none of the
 * points, every point not NULL, and in none otherwise, as `b <> NULL` holds of no row; a range of no excluded point is
 * one read.
 */
export const aRangeItsLevelExcludesAtPointsIsReadAsItsDisjointSeeksEachItsIndexRangeAlone =
	property.exhaust(
		finite((source): ExcludedCase => ({
			points: source.draw(element([0, 1, 2, 3, 4] as const)),
			upper: source.draw(element([false, true])),
			valueFirst: source.draw(element([false, true]))
		})),
		{
			needs: {},
			situations: [
				"a range alone",
				"one excluded point",
				"two excluded points",
				"three excluded points",
				"four excluded points",
				"a range of both sides",
				"a point stated value first"
			],
			check: (_, c: Case<ExcludedFeature>) => (drawn) =>
				Effect.sync(() => {
					const bound = bindSelect(excludedStatement(drawn), new AdviceScope(), catalog)
					const seeks = seeksOf(bound.statement)
					const shown = printStatement(bound.statement)
					c.note(
						drawn.points === 0
							? "a range alone"
							: drawn.points === 1
								? "one excluded point"
								: drawn.points === 2
									? "two excluded points"
									: drawn.points === 3
										? "three excluded points"
										: "four excluded points"
					)
					if (drawn.upper) {
						c.note("a range of both sides")
					}
					if (drawn.valueFirst && drawn.points > 0) {
						c.note("a point stated value first")
					}
					assert.equal(
						seeks.length,
						drawn.points + 1,
						`one seek a gap between the points\n${shown}`
					)
					for (const seek of seeks) {
						assert.ok(rangeAlone(seek), `each seek its index range alone\n${shown}`)
					}
					for (const filters of seekFilters(bound.statement)) {
						assert.deepEqual(
							filters,
							[],
							`each seek's conditions its read's index condition\n${shown}`
						)
					}
					const domain = [0, 1, 2, 3]
					const pointValues: ReadonlyArray<number | undefined> = [...domain, undefined]
					for (const [f = 0, lo = 0, hi = 0] of assignments(3, domain)) {
						for (const points of assignments(drawn.points, pointValues)) {
							const params = drawn.upper ? [f, lo, hi, ...points] : [f, lo, ...points]
							for (const b of [...domain, 4]) {
								const held = Arr.filter(seeks, (seek) =>
									Arr.every(
										seek,
										(condition) => evaluated(condition, b, params, new Map()) === true
									)
								).length
								const expected =
									b >= lo &&
									(!drawn.upper || b <= hi) &&
									Arr.every(points, (p) => p !== undefined && p !== b)
										? 1
										: 0
								assert.equal(
									held,
									expected,
									`b = ${String(b)} under ${Arr.join(
										Arr.map(params, (p) => (p === undefined ? "NULL" : String(p))),
										", "
									)}: in ${String(held)} seeks\n${shown}`
								)
							}
						}
					}
				}),
			oracle: {
				kind: "specification",
				name: "the range's values but the points, none where a point is NULL, each row of T at its f in one seek"
			},
			box: "zero to four excluded points, a range of one side or both, each point stated either way, every b and bound over four values, every point over them and NULL",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/sql/bind.ts",
					original: "\t\t\t\t\t\t? pointSplit(pointed.kept, pointed.column, excluded, written)\n",
					replacement: "\t\t\t\t\t\t? undefined\n",
					why: "One scan reads the range with the excluded points in its filter: its index condition binds b and its filter reads b again, each entry at a point read and discarded (Law 2), one seek where k + 1 stand."
				},
				{
					file: "packages/engine/src/sql/bind.ts",
					original:
						'\tconst above = (p: Expr) => binary(">", column, p)\n\tconst below = (p: Expr) => binary("<", column, p)\n',
					replacement:
						'\tconst above = (p: Expr) => binary(">=", column, p)\n\tconst below = (p: Expr) => binary("<=", column, p)\n',
					why: "The seeks are not disjoint: a row at a point is read by the seek below it and the seek above it, counted twice, where the point excludes it."
				},
				{
					file: "packages/engine/src/sql/bind.ts",
					original: "\t\tvalues.map((v) => below(v)),\n",
					replacement: '\t\t[below({ kind: "least", args: values })],\n',
					why: "The seek below the points reads below the least of them not NULL: under the points 2 and NULL it reads b at 0 and 1, rows `b <> NULL` holds of none."
				},
				{
					file: "packages/engine/src/sql/bind.ts",
					original: "\t\tvalues.map((v) => above(v))\n",
					replacement: '\t\t[above({ kind: "greatest", args: values })]\n',
					why: "The seek above the points reads above the greatest of them not NULL: under the points 1 and NULL it reads b at 2 and past, rows `b <> NULL` holds of none."
				},
				{
					file: "packages/engine/src/sql/bind.ts",
					original:
						"\t\t\twhens: [{ when: and([present, eq(rankOf(j, v), lit.int(at, types.integer))]), result: v }],\n",
					replacement:
						"\t\t\twhens: [{ when: eq(rankOf(j, v), lit.int(at, types.integer)), result: v }],\n",
					why: "A seek between two points reads between the points not NULL: under the points 0, 2 and NULL the seek between the first two reads b at 1, a row `b <> NULL` holds of none."
				},
				{
					file: "packages/engine/src/sql/bind.ts",
					original:
						'\t\t\t\t\t\t\t\twhens: [{ when: binary(k < j ? "<=" : "<", w, v), result: one }],\n',
					replacement: '\t\t\t\t\t\t\t\twhens: [{ when: binary("<", w, v), result: one }],\n',
					why: "Equal points take one rank, so no point holds the rank after theirs: under the points 0, 0 and 3 the seek above the second 0 is bounded by NULL, and b at 1 and 2 is read by no seek."
				}
			]
		}
	)

/** The scalar placeholders the gated bindings' property reads, NULL among them. */
const gatedScalars: ReadonlyArray<Valued> = [0, 1, 2, undefined]

/** The arrays an `= ANY` of the gated bindings' property reads: empty, a repeated element and a NULL among them, and NULL. */
const gatedArrays: ReadonlyArray<Valued> = [[], [0], [0, 1], [1, undefined], [0, 0, 2], undefined]

/** A placeholder's value as SQL writes it, NULL for SQL's NULL. */
const shownValue = (v: Valued): string =>
	v === undefined
		? "NULL"
		: typeof v === "object"
			? `{${Arr.join(
					Arr.map(v, (x) => (x === undefined ? "NULL" : String(x))),
					","
				)}}`
			: String(v)

/** Whether b is an item of an open case's binding under `items`, its placeholders' values. */
const atAnItem = (op: "=" | "in" | "any", items: ReadonlyArray<Valued>, b: number): boolean => {
	switch (op) {
		case "=":
		case "in":
			return Arr.some(items, (v) => v === b)
		case "any":
			return Arr.some(items, (v) => typeof v === "object" && Arr.some(v, (x) => x === b))
	}
}

/**
 * A binding of a column its level also excludes at points reaches no row at them, the `<>`s stated nowhere (sql/bind.ts
 * excluding, gates, gatedBinding): a level of T at `b = $1`, `b IN ($1, $2)` or `b = ANY ($1::integer[])` and one or
 * two `b <> $n`, each stated either way round, is read by its binding restated, each item `CASE WHEN item <> point
 * THEN item ELSE NULLIF(item, item) END`, the array's elements those its unnest delivers where each `<>` holds, no
 * `<>` among the read's conditions, and for every b and every placeholder over 0, 1, 2 and NULL, the array over the
 * empty one, one of a repeated element, one holding NULL and NULL itself, a row of T is read exactly where its b is
 * an item and at none of the points, each of them not NULL. An item whose `<>` grizzle folds to nothing,
 * `b = abs(-1) AND b <> 1`, which PostgreSQL folds the gate of to `b = NULL`, the read a Result no advice names, is
 * read as written, its `<>` a condition of the read.
 */
export const aBindingItsLevelExcludesAtPointsReachesNoRowAtThemItsExclusionsStatedNowhere =
	property.exhaust(
		finite((source): GatedCase =>
			source.draw(element([false, true]))
				? { kind: "kept" }
				: {
						kind: "open",
						op: source.draw(element(["=", "in", "any"] as const)),
						points: source.draw(element([1, 2] as const)),
						valueFirst: source.draw(element([false, true]))
					}
		),
		{
			needs: {},
			situations: [
				"an equality",
				"a membership of a list",
				"a membership of an array",
				"two excluded points",
				"a binding and its points stated value first",
				"an item grizzle folds no <> at"
			],
			check: (_, c: Case<GatedFeature>) => (drawn) =>
				Effect.sync(() => {
					const bound = bindSelect(gatedStatement(drawn), new AdviceScope(), catalog)
					const shown = printStatement(bound.statement)
					const [seek, ...others] = seeksOf(bound.statement)
					if (seek === undefined || others.length > 0) {
						assert.fail(`one read\n${shown}`)
					}
					if (drawn.kind === "kept") {
						c.note("an item grizzle folds no <> at")
						assert.ok(Arr.some(seek, excludes), `the <> a condition of the read\n${shown}`)
						return
					}
					c.note(
						drawn.op === "="
							? "an equality"
							: drawn.op === "in"
								? "a membership of a list"
								: "a membership of an array"
					)
					if (drawn.points === 2) {
						c.note("two excluded points")
					}
					if (drawn.valueFirst) {
						c.note("a binding and its points stated value first")
					}
					assert.ok(!Arr.some(seek, excludes), `no <> among the read's conditions\n${shown}`)
					const items = gatedItems(drawn.op)
					const runs =
						drawn.op === "any"
							? Arr.flatMap(gatedArrays, (array) =>
									Arr.map(assignments(drawn.points, gatedScalars), (points) => [array, ...points])
								)
							: assignments(items + drawn.points, gatedScalars)
					for (const params of runs) {
						const points = params.slice(items)
						for (const b of [0, 1, 2, 3]) {
							const held = Arr.every(
								seek,
								(condition) => evaluated(condition, b, params, new Map()) === true
							)
							const expected =
								atAnItem(drawn.op, params.slice(0, items), b) &&
								Arr.every(points, (p) => typeof p === "number" && p !== b)
							assert.equal(
								held,
								expected,
								`b = ${String(b)} under ${Arr.join(Arr.map(params, shownValue), ", ")}: read ${String(held)}\n${shown}`
							)
						}
					}
				}),
			oracle: {
				kind: "specification",
				name: "the rows at the binding's items but the points, each point's <> SQL's"
			},
			box: "an equality, a list of two and an array, one or two points, each stated either way, every b over four values and every placeholder over 0, 1, 2 and NULL, six arrays; and an item grizzle folds no <> at",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/sql/bind.ts",
					original: "\tconst gated = points.filter((p) => gates(b, p, alias, elements))\n",
					replacement: "\tconst gated = points.filter(() => false)\n",
					why: "No binding gates a point: each `<>` stays the read's filter beside the binding its index condition reads, b read again at each row the index finds (Law 2)."
				},
				{
					file: "packages/engine/src/sql/bind.ts",
					original:
						"\t\tbinding: isNonEmpty(gated) ? gatedBinding(b, gated, alias, elements) : b,\n",
					replacement: "\t\tbinding: b,\n",
					why: "The `<>`s are taken and the binding read as written: a row at a point is read, which its `<>` excludes."
				},
				{
					file: "packages/engine/src/sql/bind.ts",
					original: '\t\t\t\t\telse: { kind: "nullif", expr: item, absent: item }\n',
					replacement: "\t\t\t\t\telse: item\n",
					why: "An item at a point is read as itself: `b = CASE WHEN $1 <> $2 THEN $1 ELSE $1 END` reads the rows at $1 where $1 is the point."
				},
				{
					file: "packages/engine/src/sql/bind.ts",
					original: "\t\t\t\t\t\tgate(element)\n",
					replacement: "\t\t\t\t\t\tundefined\n",
					why: "An array's elements are every element its unnest delivers: `= ANY` reads the rows at a point the array holds."
				},
				{
					file: "packages/engine/src/sql/bind.ts",
					original:
						'\t\t\treturn { conjunct: c, ...right, side: c.right, value: c.left, schema: c.schema, op: "=" }\n',
					replacement:
						'\t\t\treturn { conjunct: c, ...right, side: c.left, value: c.left, schema: c.schema, op: "=" }\n',
					why: "An equality stated value first is restated over its value: `$1 = b` read `$1 = CASE WHEN $1 <> $2 THEN $1 ELSE NULLIF($1, $1) END`, which reads no b, every row read where $1 is no point."
				},
				{
					file: "packages/engine/src/sql/bind.ts",
					original: "\treturn f === true || f === open\n",
					replacement: "\treturn true\n",
					why: "Every point is gated, an item's `<>` grizzle folds to nothing among them: `b = abs(-1) AND b <> 1` read `b = CASE WHEN abs(-1) <> 1 THEN abs(-1) ELSE NULLIF(abs(-1), abs(-1)) END`, which PostgreSQL folds to `b = NULL`, a Result of a false one-time filter that replaces the scan the read's advice names."
				}
			]
		}
	)

/**
 * A read bound at a value its level fixes reads its level's other conditions of the bound column at that value, the
 * column read once, by its binding (sql/bind.ts Binder `#fixedLevel`, fixesAt): a level of T at `e = $1`, e of a domain
 * over integer, $1 typed at its base or at the domain, beside `b > e`, each stated either way round, reads `b > $1` in
 * its place, no condition but its binding reading e; beside `g = $2::double precision` and `g <> e`, g a float's, whose
 * binding binds it at no value, reads `g <> $1`, a point g's binding gates (excluding), no `<>` among its conditions;
 * at `e = 1` beside `b > 0 OR e = 1`, which the value folds true, reads its binding alone; at `e = $1` beside `b > e`
 * and `b > $1`, the first read `b > $1`, which the second states, reads `b > $1` once; at `e = $1` beside `b = e`
 * and `b = $2`, b held at $1 through e and at $2, reads each as written; at `e = $1` and `b = $1` beside `b = e`, read
 * `$1 = $1`, a fix restated (restatesFix), reads its two bindings alone; at `e = $1` beside S joined on `b > e AND
 * b > e`, the ON's condition stated twice (conjunctsOf), reads `b > $1` once; at `e = $1` beside S's rows at
 * `s.w = $1` LEFT JOINed and `s.w = e`, reads `s.w = $1`, false where S matches no row, a LEFT JOIN's ON fixing its
 * entry within that ON alone; and beside a derived table fenced by OFFSET 0 delivering as w the s.w of T's rows so
 * joined, and `d.w = e`, reads `d.w = $1`, its query fixing w nowhere (outputFixes). A condition stands as written
 * where the value is of another type, an int8; where it reads e alone, `e > $2`; where its read at the value folds
 * false; where the column is a float's, whose -0 = 0; where an earlier item drives the binding; where it holds a
 * sublink; and where the column is bound at two values, `e = $2` beside `e = $1`. For every b, e and g over 0, 1, 2
 * and NULL, S of no row or of one whose w is 0, 1, 2 or NULL, and each placeholder over 0, 1, 2 and NULL, a row of T
 * is read exactly where the level as written holds of it, and a joined level delivers the rows it delivers as written.
 */
export const aReadBoundAtAValueItsLevelFixesReadsItsOtherConditionsAtThatValue = property.exhaust(
	finite((source): FixedCase => {
		const kind = source.draw(
			element([
				"read",
				"pointed",
				"folded",
				"restated",
				"chained",
				"equated",
				"twice",
				"outer",
				"kept"
			] as const)
		)
		switch (kind) {
			case "read":
				return {
					kind,
					at: source.draw(element(["base", "own"] as const)),
					valueFirst: source.draw(element([false, true]))
				}
			case "pointed":
			case "folded":
			case "restated":
			case "chained":
			case "equated":
			case "twice":
				return { kind }
			case "outer":
				return { kind, through: source.draw(element(["entry", "derived"] as const)) }
			case "kept":
				return { kind, why: source.draw(element(keptFixed)) }
		}
	}),
	{
		needs: {},
		situations: [
			"a value of the column's base type",
			"a value of the column's own domain",
			"a binding and its condition stated value first",
			"a condition read at the value a point of another binding",
			"a condition read at the value folding true",
			"a condition its read at the value states again, stated once",
			"an equality with a column bound at two values, stated as written",
			"an equality of two columns each fixed at one value, a fix restated, stated nowhere",
			"a condition an ON states twice, read at the value once",
			"a LEFT JOIN's column equated with a fixed column, read at the value, NULL where it matches no row",
			"a fenced derived table's output of its LEFT JOIN's column equated with a fixed column, read at the value",
			...keptFixed
		],
		check: (_, c: Case<FixedFeature>) => (drawn) =>
			Effect.sync(() => {
				const level = fixedStatement(drawn)
				const bound = bindSelect(level.statement, new AdviceScope(), catalog)
				const shown = printStatement(bound.statement)
				if (drawn.kind === "kept") {
					c.note(drawn.why)
					assert.ok(
						conditionsReading(bound.statement, level.column) >= level.conjuncts.length,
						`${level.column} read by each of its level's conjuncts, as written\n${shown}`
					)
				}
				if (
					drawn.kind === "kept" &&
					(drawn.why === "a binding an earlier item drives" ||
						drawn.why === "a sublinked condition")
				) {
					return
				}
				if (drawn.kind === "outer") {
					c.note(
						drawn.through === "entry"
							? "a LEFT JOIN's column equated with a fixed column, read at the value, NULL where it matches no row"
							: "a fenced derived table's output of its LEFT JOIN's column equated with a fixed column, read at the value"
					)
					assert.equal(
						conditionsReading(bound.statement, "w"),
						1,
						`w = e read w = $1 at its level, a condition of w where S matches no row\n${shown}`
					)
					for (const params of fixedParams) {
						for (const tables of fixedTables) {
							assert.deepEqual(
								fixedJoinedRows(bound.statement, tables, params),
								fixedJoinedRows(level.statement, tables, params),
								`${Formatter.format(tables)} under ${Arr.join(Arr.map(params, shownValue), ", ")}\n${shown}`
							)
						}
					}
					return
				}
				const [seek, ...others] = seeksOf(bound.statement)
				if (seek === undefined || others.length > 0) {
					assert.fail(`one read\n${shown}`)
				}
				const reading = (column: string): number =>
					Arr.filter(seek, (x) => readsColumn(x, column)).length
				switch (drawn.kind) {
					case "read":
						c.note(
							drawn.at === "base"
								? "a value of the column's base type"
								: "a value of the column's own domain"
						)
						if (drawn.valueFirst) {
							c.note("a binding and its condition stated value first")
						}
						assert.ok(
							reading("e") === 1 && seek.length === level.conjuncts.length,
							`e read by its binding alone, its condition read at $1\n${shown}`
						)
						break
					case "pointed":
						c.note("a condition read at the value a point of another binding")
						assert.ok(
							!Arr.some(seek, excludes) && reading("g") === 1 && reading("e") === 1,
							`g and e read by their bindings alone, no <> among the read's conditions\n${shown}`
						)
						break
					case "folded":
						c.note("a condition read at the value folding true")
						assert.equal(seek.length, 1, `the read's binding alone\n${shown}`)
						break
					case "restated":
						c.note("a condition its read at the value states again, stated once")
						assert.ok(
							seek.length === 2 && reading("b") === 1 && reading("e") === 1,
							`b > e read b > $1 at e's value, the b > $1 beside it stated once\n${shown}`
						)
						break
					case "chained":
						c.note("an equality with a column bound at two values, stated as written")
						assert.ok(
							seek.length === 3 && reading("b") === 2 && reading("e") === 2,
							`b = e as written, neither b nor e read at a value\n${shown}`
						)
						break
					case "equated":
						c.note(
							"an equality of two columns each fixed at one value, a fix restated, stated nowhere"
						)
						assert.ok(
							seek.length === 2 && reading("b") === 1 && reading("e") === 1,
							`b = e read $1 = $1 at the value each binding fixes, a fix restated, stated nowhere\n${shown}`
						)
						break
					case "twice":
						c.note("a condition an ON states twice, read at the value once")
						assert.ok(
							seek.length === 2 && reading("b") === 1 && reading("e") === 1,
							`b > e, stated twice in S's ON, read b > $1 once\n${shown}`
						)
						break
					case "kept":
						break
				}
				for (const params of fixedParams) {
					for (const row of fixedRows) {
						const held = Arr.every(seek, (x) => armHeld(x, row, params) === true)
						const written = Arr.every(level.conjuncts, (x) => armHeld(x, row, params) === true)
						assert.equal(
							held,
							written,
							`${Formatter.format(row)} under ${Arr.join(Arr.map(params, shownValue), ", ")}: read ${String(held)}\n${shown}`
						)
					}
				}
			}),
		oracle: {
			kind: "specification",
			name: "the rows the level as written holds of, in SQL's three values"
		},
		box: "a binding of e at a value of its base or its domain beside one condition of e and b, each stated either way; a second binding g's point at the value, g a float's; a condition folding true at it; a bound of b by e beside b's by the value, which its read states again; an equality of b and e beside e's at the value and b's at another, both stated as written; an equality of b and e beside each one's binding at the value, stated nowhere; a bound of b by e an ON states twice; a LEFT JOIN's column, and a fenced derived table's output of one, equated with e at the value; and seven conditions kept as written, every row over b, e and g of 0, 1, 2 and NULL, S of no row or of one whose w is 0, 1, 2 or NULL, and every placeholder over 0, 1, 2 and NULL",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\t? e.args.flatMap(conjunctsIn)\n",
				replacement: "\t\t? [e]\n",
				why: "A conjunction read as one conjunct: an OR's arm that is an AND is one condition of its arm, so the arm's conditions are never read at the value its level fixes, and the arm the fix makes false is read as written."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "pg is ColumnPgTypes => pg?.identity === true\n",
				replacement: "pg is ColumnPgTypes => pg !== undefined\n",
				why: "A float's column is read at its value: `g = $1::double precision AND b > g` read `b > $1::double precision`, where a row's g = -0 the value 0 equals, each read apart by an operator that tells them apart."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "(sameTypeRef(at, pg.own) || sameTypeRef(at, pg.base))\n",
				replacement: "true\n",
				why: "A value of another type is read in place of the column: `e = $1::bigint AND b > e` read `b > $1::bigint`, an int8 comparison where the condition stated an integer's."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "(sameTypeRef(at, pg.own) || sameTypeRef(at, pg.base))\n",
				replacement: "sameTypeRef(at, pg.base)\n",
				why: "A value typed at the column's own domain is no value of it: `$1 = e AND e < b` keeps `e < b`, e read again in a filter beside its binding."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "(sameTypeRef(at, pg.own) || sameTypeRef(at, pg.base))\n",
				replacement: "sameTypeRef(at, pg.own)\n",
				why: "A value typed at the column's base is no value of it: `e = $1 AND b > e` keeps `b > e`, e read again in a filter beside its binding."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					"\t\t\treturn fixed !== c && [...qualifiersOf(r)].some((a) => level.has(a)) && admits(r)\n",
				replacement: "\t\t\treturn fixed !== c && admits(r)\n",
				why: "A condition of the bound column alone is read at the value: `e = $1 AND e > $2` read `$1 > $2`, a condition of no column of the read, which PostgreSQL reads as a one-time filter its advice names no scan of."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					"\t\t\treturn fixed !== c && [...qualifiersOf(r)].some((a) => level.has(a)) && admits(r)\n",
				replacement: "\t\t\treturn fixed !== c && [...qualifiersOf(r)].some((a) => level.has(a))\n",
				why: "A condition whose read at the value folds false is read so: `(e > 1 AND b > 0) OR (e > 2 AND b > 1)` at `e = 1` read `(1 > 1 AND b > 0) OR (1 > 2 AND b > 1)`, which PostgreSQL folds to a false one-time filter, a Result in place of the scan the read's advice names."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\t\t\t? asCondition(r)\n",
				replacement: "\t\t\t\t? [r]\n",
				why: "A condition whose read at the value folds true stays a condition: `b > 0 OR e = 1` at `e = 1` read `b > 0 OR 1 = 1`, a filter PostgreSQL folds away beside the binding, the read holding a conjunct it states nowhere."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\t\t\t\texcludedPoints(stated.flat(), written, b.column, table, fixed),\n",
				replacement: "\t\t\t\t\texcludedPoints([], written, b.column, table, fixed),\n",
				why: "A binding gates no point its level's conditions exclude: `g <> e` at `e = $1`, which the level reads `g <> $1` (Binder #fixedLevel), stays a filter beside g's binding, g read again at each row it reaches."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\t\t![...freeQualifiersOf(value)].some((a) => level.has(a)) &&\n",
				replacement: "",
				why: "A binding an earlier item drives fixes no value of its level: the probe's `b > e` at `e = s.k::integer` read `b > s.k::integer`, the read's condition read as one of S's row."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\topaque(c)\n\t\t? c\n",
				replacement: "\tfalse\n\t\t? c\n",
				why: "A sublinked condition is read at the value, its sublink's levels read under the read's alias with it: `EXISTS (.. s.k = t.e ..)` read `EXISTS (.. s.k = $1 ..)`, which a sublink declaring t again would read as its own t's."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					"\t\tconst stated = distinctConjuncts(where.flatMap((c) => read(c, fixes)).map(compared), opaque)\n",
				replacement: "\t\tconst stated = where.flatMap((c) => read(c, fixes)).map(compared)\n",
				why: "A condition its read at the value states again is stated twice: `e = $1 AND b > e AND b > $1` reads `b > e` as `b > $1` beside the `b > $1` written, b read twice where one condition bounds it, an index condition and a filter of one column (Law 2)."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\t\trefuse(e.ref)\n",
				replacement: "",
				why: "A column bound at two values is read at the first: `e = $1 AND e = $2 AND b > e` read `b > $1`, a value the order of its bindings alone picks, `$2` had they been stated the other way."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\tfor (let grew = refused.size > 0; grew;) {\n",
				replacement: "\tfor (let grew = false; grew;) {\n",
				why: "A column equated with one bound at two values is read at the value the order of the equalities picks: `e = $1 AND b = e AND b = $2` refuses b alone and reads `b = e` as `b = $1`, where stated `b = $2` first it would refuse e and read `$2 = e`."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\texprText(read.left) === exprText(read.right)\n",
				replacement: "\tfalse\n",
				why: "A fix restated stays a condition: `e = $1 AND b = $1 AND b = e` reads `b = e` as `$1 = $1`, a filter beside both bindings, e and b each read twice where one binds each (Law 2)."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: '\t\tconst inner = taken.filter((t) => t.entry.join !== "left")\n',
				replacement: "\t\tconst inner = taken\n",
				why: "A LEFT JOIN's ON fixes its entry's columns for its whole level: `s.w = t.e` beside `t.e = $1`, S LEFT JOINed on `s.w = $1`, read `$1 = $1`, a fix restated and stated nowhere (restatesFix), so a row of T that matches no row of S, its s.w NULL, is read, which `s.w = t.e` excludes."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: '\tconst inner = entries.filter((e) => e.join !== "left")\n',
				replacement: "\tconst inner = entries\n",
				why: "A derived table's LEFT JOIN's ON fixes the output it delivers: `d.w = t.e` beside `t.e = $1`, d fenced by OFFSET 0 delivering as w the s.w of S LEFT JOINed on `s.w = $1`, read `$1 = $1`, stated nowhere, so a row of d whose w is NULL, S matching no row, is read beside T's, which `d.w = t.e` excludes."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\tdistinctConjuncts(filter.flatMap(conjunctsIn), opaque)\n",
				replacement: "\tfilter.flatMap(conjunctsIn)\n",
				why: "An ON's conjunct stated twice is read twice: S joined on `b > e AND b > e` beside `e = $1` reads `b > $1` twice, b read by two conditions where one bounds it, an index condition and a filter of one column (Law 2)."
			}
		]
	}
)

/**
 * The constant folder reads a constant as PostgreSQL's input reads it, or folds it to nothing (sql/bind.ts uuidOf,
 * castFolded): a UUID spelling uuid_in reads (an optional `{…}`, 32 hex digits, a single `-` after any group of four but
 * the last) folds to the canonical UUID, so `spelling <> canonical` is false and the level reads `WHERE false`, as a
 * uuid literal or as a text cast to uuid; a spelling uuid_in refuses (22P02) folds to nothing and the conjunct stands,
 * PostgreSQL's to refuse; a numeric cast to float8 that underflows to zero from a nonzero value (1e-400) folds to
 * nothing, as float8in refuses it (22003), while a nonzero subnormal (1e-310) folds to its value.
 */
export const theConstantFolderReadsAConstantAsPostgreSqlsInputReadsItOrFoldsItToNothing =
	property.exhaust(
		finite((source): FoldedInputCase =>
			source.draw(element([true, false]))
				? {
						kind: "uuid",
						at: source.draw(
							element(
								nonEmpty(
									Arr.map(uuidSpellings, (_, at) => at),
									"the spellings"
								)
							)
						),
						cast: source.draw(element([false, true]))
					}
				: { kind: "float", zeros: source.draw(element([309, 399] as const)) }
		),
		{
			needs: {},
			situations: [
				"a UUID spelling uuid_in reads",
				"a UUID spelling uuid_in refuses",
				"a UUID text cast to uuid",
				"a numeric underflowing float8",
				"a numeric float8 holds as a subnormal"
			],
			check: (_, c: Case<FoldedInputFeature>) => (drawn) =>
				Effect.sync(() => {
					const statement = bindSelect(
						foldedInputStatement(drawn),
						new AdviceScope(),
						catalog
					).statement
					const printed = printStatement(statement)
					const folded = readsNoRow(statement)
					if (drawn.kind === "uuid") {
						const reads = uuidSpellings[drawn.at]?.reads === true
						c.note(reads ? "a UUID spelling uuid_in reads" : "a UUID spelling uuid_in refuses")
						if (drawn.cast) {
							c.note("a UUID text cast to uuid")
						}
						assert.equal(
							folded,
							reads,
							`${uuidSpellings[drawn.at]?.text ?? ""} folds exactly where uuid_in reads it\n${printed}`
						)
						return
					}
					c.note(
						drawn.zeros === 399
							? "a numeric underflowing float8"
							: "a numeric float8 holds as a subnormal"
					)
					assert.equal(
						folded,
						drawn.zeros === 309,
						`1e-${String(drawn.zeros + 1)}::numeric::float8 folds exactly where float8in reads it\n${printed}`
					)
				}),
			oracle: {
				kind: "specification",
				name: "PostgreSQL's uuid_in and float8in, each input read or refused"
			},
			box: "fifteen spellings of one UUID, each as a uuid literal and as a text cast to uuid, and 1e-310 and 1e-400 cast to float8",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/scalar/values/uuid.ts",
					original:
						'\t\tif (text.startsWith("-", at) && byte % 2 === 1 && byte < uuidBytes - 1) {\n',
					replacement: '\t\tif (text.startsWith("-", at) && byte % 2 === 1) {\n',
					why: "A hyphen after the last group is read: `…0a11-`, which uuid_in refuses, folds to the canonical UUID and the level reads no row where PostgreSQL raises 22P02."
				},
				{
					file: "packages/engine/src/scalar/values/uuid.ts",
					original: '\tif (at !== text.length) {\n\t\treturn Result.err("uuidSyntax")\n\t}\n',
					replacement: "",
					why: "Text past the UUID is ignored: a closing `}` with no opening one folds, where uuid_in refuses it."
				},
				{
					file: "packages/engine/src/scalar/compute/cast.ts",
					original:
						'\treturn (finite && !Number.isFinite(x)) || (!zero && x === 0) ? Result.err("fits") : Result.ok(x)\n',
					replacement:
						'\treturn finite && !Number.isFinite(x) ? Result.err("fits") : Result.ok(x)\n',
					why: "A numeric underflowing float8 folds to zero: 1e-400::numeric::float8 = 0 folds true, where float8in raises 22003."
				}
			]
		}
	)

/**
 * A literal point a range's literal bound already holds out splits nothing and is stated nowhere (sql/bind.ts
 * outsideRange): a level of T at `b > 100 AND b <> 0` is one seek, its index range alone, the point implied, where
 * `b > 100 AND b <> 150` is two, the range minus 150.
 */
export const aPointTheRangesLiteralBoundHoldsOutSplitsNothing = property.exhaust(
	finite((source) => source.draw(element([0, 150] as const))),
	{
		needs: {},
		situations: ["a point the range holds out", "a point inside the range"],
		check: (_, c: Case<"a point the range holds out" | "a point inside the range">) => (point) =>
			Effect.sync(() => {
				const bound = bindSelect(literalPointStatement(point), new AdviceScope(), catalog)
				const seeks = seeksOf(bound.statement)
				const shown = `b > 100 AND b <> ${String(point)}\n${printStatement(bound.statement)}`
				c.note(point === 0 ? "a point the range holds out" : "a point inside the range")
				assert.equal(seeks.length, point === 0 ? 1 : 2, shown)
				for (const seek of seeks) {
					assert.ok(rangeAlone(seek), `each seek its index range alone\n${shown}`)
				}
			}),
		oracle: { kind: "specification", name: "the range's values but the points it reaches" },
		box: "one point outside the range's literal bound and one inside",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					"\t\t\t\t\t\t\toutside: outsideRange(p.value, pointed.bounds, written, pointed.column)\n",
				replacement: "\t\t\t\t\t\t\toutside: false\n",
				why: "A point the range's literal bounds already hold out splits the read as one inside it does: `b > 100 AND b <> 0` is two seeks, one of them below 0, which no row reaches."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					"\t\tfor (const p of points.filter((q) => q.outside)) {\n\t\t\ttake(p.conjunct, ...foldedText(true, [p.conjunct]))\n\t\t}\n",
				replacement: "",
				why: "A point the range holds out stays the read's filter: `b > 100 AND b <> 0` reads b in its index condition and again in its filter at each row the index finds (Law 2), a check the range already proves."
			}
		]
	}
)

/**
 * A split read's filter its seeks take reads the column it names in every seek (sql/bind.ts derivedEntry `columns`): a
 * level of X at `k >= $1 AND k <> $2` beside `x.<c> + 1 < $3` is two seeks, each filtering the column c, whether c is
 * `a` or `c1`, a field named as the generated c<n> the seeks deliver another column as.
 */
export const aSplitReadsFilterReadsTheColumnItNamesInEverySeek = property.exhaust(
	finite((source) => source.draw(element(["a", "c1"] as const))),
	{
		needs: {},
		situations: ["a filter of a", "a filter of c1"],
		check: (_, c: Case<"a filter of a" | "a filter of c1">) => (filtered) =>
			Effect.sync(() => {
				const bound = bindSelect(splitFilterStatement(filtered), new AdviceScope(), catalog)
				const seeks = seeksOf(bound.statement)
				const shown = `x.${filtered} + 1 < $3\n${printStatement(bound.statement)}`
				c.note(filtered === "a" ? "a filter of a" : "a filter of c1")
				assert.equal(seeks.length, 2, shown)
				for (const seek of seeks) {
					assert.ok(
						Arr.some(
							seek,
							(e) =>
								e.kind === "binary" &&
								e.op === "<" &&
								e.left.kind === "binary" &&
								e.left.left.kind === "column" &&
								e.left.left.column === filtered
						),
						`each seek filters ${filtered}\n${shown}`
					)
				}
			}),
		oracle: { kind: "specification", name: "the filter of the column the statement names" },
		box: "a filter of X's a, and of X's c1, a field named as a derived table's generated column",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					"\tconst pushed = pushedThrough(q, alias, c, (column) => names.indexOf(column), folds)\n",
				replacement:
					"\tconst pushed = pushedThrough(q, alias, c, (column) => selectColumns(q).indexOf(column), folds)\n",
				why: "The filter is pushed into the seeks by the names they deliver, c1 for X's a: the filter of X's c1 filters a in every seek, and rows whose c1 + 1 < $3 fails are read."
			}
		]
	}
)

/**
 * A world view's read is shaped as its installation bound it, whatever its reader restricts (sql/bind.ts tableEntry
 * `apart`): a body reading X at a search document's match beside a bound of its a reads the match alone, a fenced level
 * of its own through X's GIN index, and so does its reader at `w.k = $1`, which keys X but passes no fence, a filter
 * above the match, never a seek of X that its installed text holds no level for.
 */
export const aWorldViewsMatchReadApartIsReadApartUnderEveryRestrictionOfItsReader =
	property.exhaust(finite(boolean), {
		needs: {},
		situations: ["a reader of no restriction", "a reader keying the view's table"],
		check:
			(_, c: Case<"a reader of no restriction" | "a reader keying the view's table">) =>
			(restricted) =>
				Effect.sync(() => {
					const read = searchWorldRead(restricted)
					const bound = bindSelect(read.statement, new AdviceScope(), read.catalog)
					const shown = printStatement(read.statement)
					c.note(restricted ? "a reader keying the view's table" : "a reader of no restriction")
					const scans = Arr.flatMap(bound.plan.levels, (level) =>
						Arr.map(levelItems(level), (item) => item.scan.kind)
					)
					assert.ok(
						Arr.contains(scans, "bitmap"),
						`X matched through its GIN index alone\n${shown}`
					)
				}),
		oracle: { kind: "specification", name: "the installed body's levels, a match read apart" },
		box: "a reader of the view at no condition and at its table's key",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original: '\t\t\t\tshaping.kind === "search" &&\n',
				replacement: '\t\t\t\taccess.kind === "search" &&\n',
				why: "The reader's key equality makes X's read a seek, so the match is not read apart where the installation read it apart: the body bound again mints fewer names than its installation's, an internal compiler error refusing a lawful read."
			}
		]
	})

/**
 * A world view's reader's qual passes its security barrier exactly where PostgreSQL's leakproofness check passes it
 * (sql/bind.ts passesBarrier, leakFree; PostgreSQL 19's clauses.c contain_leaked_vars_walker): `w.wa = $1 + 1`, the
 * view's column bare under the leakproof `=`, binds T's a, and `w.wa + 1 = $1`, the column under int4pl, which pg_proc
 * holds leaky, stays above the barrier, a filter of the view's scan, so T's read asks no index of a or of a + 1.
 */
export const aWorldReadersQualOverAViewColumnUnderALeakyFunctionStaysAboveTheBarrier =
	property.exhaust(finite(boolean), {
		needs: {},
		situations: ["the column bare", "the column under a leaky operator"],
		check: (_, c: Case<"the column bare" | "the column under a leaky operator">) => (computed) =>
			Effect.sync(() => {
				const statement = barrierReaderStatement(computed)
				const bound = bindSelect(statement, new AdviceScope(), catalog)
				const shown = printStatement(statement)
				c.note(computed ? "the column under a leaky operator" : "the column bare")
				const sought = Arr.map(
					Arr.filter(planRequests(bound.plan), (r) => r.relation === "T"),
					(r) => Arr.map(keysInOrder(r.keys), (k) => keyTermText(k.column))
				)
				assert.deepEqual(sought, computed ? [] : [["a"]], shown)
			}),
		oracle: {
			kind: "specification",
			name: "PostgreSQL 19.0's contain_leaked_vars: a leaky function over a view's column keeps its qual above the barrier"
		},
		box: "a reader's equality of the view's column bare and under int4pl",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\tif (operands === undefined || !operands.every(leakFree)) {\n",
				replacement: "\tif (operands === undefined) {\n",
				why: "A qual of the view's column under int4pl is pushed past the barrier PostgreSQL keeps it above: T's read in the view's body is planned at the computed key a + 1, an index PostgreSQL never reads it through, and the qual reads every row of the view before a policy filters it."
			}
		]
	})

/**
 * A sublink binds every FROM item it reads by the name the item is written under (sql/bind.ts walkedFacts, writtenOf),
 * an unaliased CTE read by its CTE's name, so its conjunct's free qualifiers are its level's alone however the read is
 * spelled: a take of T at a comparison with a sublink of a CTE at its b is planned the same whether the sublink names
 * the CTE by an alias or by its name.
 */
export const aSublinksCteReadIsBoundByItsWrittenNameHoweverItIsSpelled = property.exhaust(
	finite(boolean),
	{
		needs: {},
		situations: ["the CTE read by its name", "the CTE read under an alias"],
		check: (_, c: Case<"the CTE read by its name" | "the CTE read under an alias">) => (aliased) =>
			Effect.sync(() => {
				c.note(aliased ? "the CTE read under an alias" : "the CTE read by its name")
				const plan = (spelled: boolean) =>
					bindSelect(sublinkCteStatement(spelled), new AdviceScope(), catalog).plan
				assert.deepEqual(plan(aliased), plan(true), printStatement(sublinkCteStatement(aliased)))
			}),
		oracle: {
			kind: "universal",
			name: "invariance: a read's plan is the same however its sublink spells a CTE read"
		},
		box: "a take of T at a comparison with a sublink of a CTE, the CTE read by its name and under an alias",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original: '\t\t\tconst written = item.kind === "joins" ? undefined : writtenOf(item)\n',
				replacement: '\t\t\tconst written = "alias" in item ? item.alias : undefined\n',
				why: "An unaliased CTE read binds no name in its sublink, so the comparison reads the CTE as a free qualifier: it is no filter of T's walk alone, and the take walks T's (b, a) index past every row the comparison rejects, where the same take spelled with an alias is read in no order."
			}
		]
	}
)

/**
 * A take's walk binds nothing past its boundary, the first column of its walked order no `=` binds (sql/bind.ts walkOf,
 * orderedIndex): `b IN ($1, $2) ORDER BY a, b` walks no index, its membership behind an unbounded a, which PostgreSQL
 * reads by a skip scan, so it seeks b's values and sorts what they reach; a vector's `=`, whose column has one value in
 * every row, leads the walk wherever the order names it, `v = $1 ORDER BY a, v` walking (v, a), and the walk's boundary
 * is the column after it, so `v = $1 AND a > $2 ORDER BY v, a` walks (v, a) from the range's first entry, where reading
 * the range and sorting it reads every row it matches.
 */
export const aTakesWalkBindsNoColumnPastItsBoundaryAndAVectorsEqualityLeadsIt = property.exhaust(
	finite((source) => source.draw(element(["behind", "led", "named"] as const))),
	{
		needs: {},
		situations: [
			"a membership behind the order's first column",
			"a vector's equality leading a range",
			"a vector's equality the order names late"
		],
		check:
			(
				_,
				c: Case<
					| "a membership behind the order's first column"
					| "a vector's equality leading a range"
					| "a vector's equality the order names late"
				>
			) =>
			(shape: WalkShape) =>
				Effect.sync(() => {
					c.note(
						shape === "behind"
							? "a membership behind the order's first column"
							: shape === "led"
								? "a vector's equality leading a range"
								: "a vector's equality the order names late"
					)
					const statement = walkShapeStatement(shape)
					const walks = Arr.map(
						Arr.filter(
							planRequests(bindSelect(statement, new AdviceScope(), catalog).plan),
							(r) => r.use === "take seek"
						),
						(r) => Arr.map(keysInOrder(r.keys), (k) => keyTermText(k.column))
					)
					assert.deepEqual(walks, shape === "behind" ? [] : [["v", "a"]], printStatement(statement))
				}),
		oracle: {
			kind: "specification",
			name: "the walk's rule: equalities, then its boundary, nothing bound past it"
		},
		box: "a membership behind the order, a vector's equality leading a range, and one the order names late",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original: '\t\tbound.every((b) => b.op === "=" || b.column === index.boundary)\n',
				replacement:
					'\t\tbound.every((b) => b.op === "=" || index.order.some((o) => o.column === b.column))\n',
				why: "A membership of any column of the walk's order is its index condition: `b IN ($1, $2) ORDER BY a, b` walks (a, b), b behind an unbounded a, a skip scan's descent for each value of a until k rows are out."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\tconst leading = unfixing.filter((c) => !begun.some((o) => o.column === c))\n",
				replacement:
					"\tconst leading = unfixing.filter((c) => !stated.some((o) => o.column === c))\n",
				why: "A vector's equality the order names late leads nothing: `v = $1 ORDER BY a, v` walks (a, v), its `=` behind an unbounded a, read by a skip scan."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\tboundary: walked.find((o) => !unfixing.includes(o.column))?.column\n",
				replacement: "\t\tboundary: walked[leading.length]?.column\n",
				why: "The walk's boundary is the vector its `=` binds where the order begins with it: `v = $1 AND a > $2 ORDER BY v, a` ranges a, a key the walk does not start at, so it reads the range and sorts every row it matches."
			}
		]
	}
)

/**
 * A read's one computed key of a value no bound sizes is chosen among the equalities bound before its scan alone
 * (sql/bind.ts withComputedKeys, comparedSideOf, ScanScope): T beside S after it at `t.b::text = $1` and
 * `t.a::text = s.w::text` is sought at b's text, its level's placeholder, where a's, the least text but equated with
 * the later S, which binds nothing of T's scan, took the one key and left T read whole beside both as filters.
 */
export const aLaterItemsEqualityClaimsNoComputedKeyOfARead = property.exhaust(
	finite((source) => source.draw(element([0] as const))),
	{
		needs: {},
		situations: [],
		check: () => () =>
			Effect.sync(() => {
				const statement = laterComputedKeyStatement()
				const sought = Arr.map(
					Arr.filter(
						planRequests(bindSelect(statement, new AdviceScope(), catalog).plan),
						(r) => r.relation === "T"
					),
					(r) => Arr.map(keysInOrder(r.keys), (k) => keyTermText(k.column))
				)
				assert.deepEqual(sought, [['("b"::"pg_catalog"."text")']], printStatement(statement))
			}),
		oracle: {
			kind: "specification",
			name: "the computed key of the equality bound before the scan"
		},
		box: "one level of T beside a later S at two computed texts",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					"\t\t\t[tier(own, true), tier(own, false), tier(armed, true), tier(armed, false)],\n",
				replacement:
					"\t\t\t[[...tier(own, true), ...tier(own, false)], [...tier(armed, true), ...tier(armed, false)]],\n",
				why: "The later S's equality claims T's one unsized computed key, a's the least text: b's equality is a filter, and T is read whole at every row beside both."
			}
		]
	}
)

/**
 * A derived table's level reads an inner join's ON as it reads its WHERE (sql/bind.ts derivedEntry `pools`), as a
 * stored read's does: T joined to S's groups at `g.k = t.b` reads each row's one group, S sought at its key, whether
 * the join states the condition in its ON or the level in its WHERE, where the ON's was a hash join of every group.
 */
export const aDerivedTablesJoinConditionBindsItWhereverTheFromStatesIt = property.exhaust(
	finite(boolean),
	{
		needs: {},
		situations: ["the condition in the level's WHERE", "the condition in the join's ON"],
		check:
			(_, c: Case<"the condition in the level's WHERE" | "the condition in the join's ON">) =>
			(inOn) =>
				Effect.sync(() => {
					c.note(inOn ? "the condition in the join's ON" : "the condition in the level's WHERE")
					const statement = joinedGroupsStatement(inOn)
					const sought = Arr.map(
						planRequests(bindSelect(statement, new AdviceScope(), catalog).plan),
						(r) => [r.relation, ...Arr.map(keysInOrder(r.keys), (k) => keyTermText(k.column))]
					)
					assert.deepEqual(sought, [["S", "k"]], printStatement(statement))
				}),
		oracle: {
			kind: "specification",
			name: "each row's group read at its key, the condition stated anywhere"
		},
		box: "T joined to S's groups, the condition in the WHERE and in the ON",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original: '\t\tconst pools = entry.join === "left" ? [ons] : [where, ons]\n',
				replacement: '\t\tconst pools = entry.join === "left" ? [ons] : [where]\n',
				why: "An inner join's ON is no condition of its derived table's level: the groups joined ON g.k = t.b are derived whole and hashed, every group of S, where the same condition in the WHERE reads each row's one group at S's key."
			}
		]
	}
)

/**
 * A write's target its condition states at a tuple id is read at that tid alone (sql/bind.ts written `atTid`): a DELETE
 * of T at `t.ctid = $1`, an upkeep's removal of a stale row, is planned as a TID scan of T, one heap fetch, never
 * through an index or whole.
 */
export const aWritesTargetAtATupleIdIsReadByItsTid = property.exhaust(
	finite((source) => source.draw(element([0] as const))),
	{
		needs: {},
		situations: [],
		check: () => () =>
			Effect.sync(() => {
				const bound = bindStatement(tidDeleteStatement, new AdviceScope(), catalog, keyedReads)
				const scans = Arr.flatMap(bound.plan.levels, (level) =>
					Arr.map(scannedItems(level), (item) => item.scan.kind)
				)
				assert.deepEqual(scans, ["tid"], printStatement(bound.statement))
			}),
		oracle: { kind: "specification", name: "a write's target read at its tid by a TID scan" },
		box: "one DELETE of T at a tuple id",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					'\t\t\t\t: where\n\t\t\t\t\t\t.map((c) => bindingOf(c, written, catalogTable))\n\t\t\t\t\t\t.find((b): b is Equality => b?.op === "=" && b.column === tupleId)\n',
				replacement: "\t\t\t\t: undefined\n",
				why: "A write's target its condition states at a tuple id is read whole: T is read by a Seq Scan for its one row at $1, where a TID scan fetches it."
			}
		]
	}
)

/**
 * A conjunct that excludes every arm of the derived table it reads is no conjunct of its query (sql/bind.ts pushedInto
 * `noRow`): U beside the UNION of T's a headed 1 and S's k headed 2 at `d.h = 3` compiles, the conjunct its reader's
 * filter, where pushed in it would leave PostgreSQL a query of no row and no read the advice names.
 */
export const aConjunctExcludingEveryArmOfADerivedTableStaysItsReadersFilter = property.exhaust(
	finite((source) => source.draw(element([0] as const))),
	{
		needs: {},
		situations: [],
		check: () => () =>
			Effect.sync(() => {
				const bound = bindSelect(excludedUnionStatement(), new AdviceScope(), catalog)
				const shown = printStatement(bound.statement)
				assert.ok(Str.includes('WHERE "r2"."h" = 3')(shown), shown)
			}),
		oracle: {
			kind: "specification",
			name: "a conjunct that excludes every arm stays its reader's filter"
		},
		box: "one read beside a union its conjunct excludes every arm of",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\treturn pushed === noRow ? undefined : pushed\n",
				replacement:
					'\treturn pushed === noRow ? defect("a conjunct excludes every row of the query it reads") : pushed\n',
				why: "A conjunct that leaves a derived table's query no row is refused as an internal compiler error, where a provably empty read compiles: U beside a union its conjunct excludes every arm of dies in the binding."
			}
		]
	}
)

/**
 * A take folds the fenced projection it reads into its own core (sql/bind.ts takenThrough, foldOf): an ordered take of
 * k of a plain projection, an ordered take of one row of a DISTINCT projection, its DISTINCT dropped (the first row of
 * any order is a distinct one), and a take of one row in no order of it, each reads T itself at its level, no derived
 * table, so its LIMIT reaches the stored read it takes, where the fence kept PostgreSQL reading every row behind it.
 */
export const aTakeFoldsTheFencedProjectionItReads = property.exhaust(
	finite((source) => source.draw(element(["ordered", "distinct", "unordered"] as const))),
	{
		needs: {},
		situations: [
			"an ordered take of k",
			"an ordered take of one of a DISTINCT",
			"a take of one in no order"
		],
		check:
			(
				_,
				c: Case<
					| "an ordered take of k"
					| "an ordered take of one of a DISTINCT"
					| "a take of one in no order"
				>
			) =>
			(shape: FoldedTake) =>
				Effect.sync(() => {
					c.note(
						shape === "ordered"
							? "an ordered take of k"
							: shape === "distinct"
								? "an ordered take of one of a DISTINCT"
								: "a take of one in no order"
					)
					const bound = bindSelect(foldedTakeStatement(shape), new AdviceScope(), catalog)
					const body = bound.statement.body
					const items: ReadonlyArray<string> =
						body.kind === "core" ? Arr.map(body.from, (item) => item.kind) : [body.kind]
					assert.deepEqual(items, ["read"], printStatement(bound.statement))
				}),
		oracle: {
			kind: "specification",
			name: "the take's core reads the stored table its projection reads"
		},
		box: "a plain projection under an ordered take of k, a DISTINCT one under ordered and unordered takes of one",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\t\t\t\t? takenThrough(text, stated.orderBy, oneRowLimit(access.expr))\n",
				replacement: "\t\t\t\t\t? undefined\n",
				why: "An ordered take's fenced projection stands between its ORDER BY and T's read: PostgreSQL reads every row of T at f and sorts them for the first k."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: '\tif (one && plain) {\n\t\treturn "oneRow"\n',
				replacement: "\tif (one) {\n\t\treturn undefined\n",
				why: "A take of one row keeps the DISTINCT beneath it: T's every row at b is read, made distinct and sorted for the first."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					'\t\t\t\t\t: limit.kind === "count" && stated.orderBy.length === 0 && oneRowLimit(limit.count)\n',
				replacement: "\t\t\t\t\t: false\n",
				why: "A take of one row in no order folds nothing: the DISTINCT beneath its LIMIT 1 reads every row of T at b for its one."
			}
		]
	}
)

/**
 * A FOUND probe's query is bound as PostgreSQL plans `SELECT 1 FROM (<query>) AS <alias>` (sql/bind.ts Binder pl
 * `whenFound`): a bare query, which PostgreSQL pulls up, its read at the PERFORM's own level, the top; a limited query,
 * which it never pulls up, its read in a level of its own under the binding's name for the probe's alias, the top level
 * reading that level's rows.
 */
export const aFoundProbesQueryIsPlannedWherePostgreSqlPlansItsDerivedTable = property.exhaust(
	finite(boolean),
	{
		needs: {},
		situations: ["a bare query", "a limited query"],
		check: (_, c: Case<"a bare query" | "a limited query">) => (limited) =>
			Effect.sync(() => {
				c.note(limited ? "a limited query" : "a bare query")
				const bound = bindBlock(foundProbeBlock(limited), new AdviceScope(), catalog, keyedReads)
				const [probe] = bound.block.body
				const levels: ReadonlyArray<readonly [string, ReadonlyArray<string>]> = Arr.map(
					bound.plan.levels,
					(level) =>
						[
							level.name.kind === "named" ? level.name.name : "top",
							Arr.map(levelItems(level), (item) => item.scan.kind)
						] as const
				)
				assert.deepEqual(
					levels,
					limited
						? [
								[probe.kind === "whenFound" ? probe.alias : "", ["seq"]],
								["top", ["rows"]]
							]
						: [["top", ["seq"]]],
					"the probe's query planned where PostgreSQL plans it"
				)
			}),
		oracle: {
			kind: "specification",
			name: "PostgreSQL's plan of SELECT 1 FROM (<query>) AS <alias>"
		},
		box: "a FOUND probe of a bare and of a limited query",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\t\t\tconst pulledUp = simpleCore(s.query) !== undefined\n",
				replacement: "\t\t\t\tconst pulledUp = true\n",
				why: "Every probe's query is bound as the top level its PERFORM is: a limited query, which PostgreSQL plans under the probe's alias, is advised under the top level's name, and the plan names no level PostgreSQL makes."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\t\t\tconst pulledUp = simpleCore(s.query) !== undefined\n",
				replacement: "\t\t\t\tconst pulledUp = false\n",
				why: "A bare query's probe is planned apart, fenced where PostgreSQL pulls it up: an OFFSET 0 PL/pgSQL never wrote, a level PostgreSQL did not plan."
			}
		]
	}
)

/**
 * A comparison of a stored column under casts compares the column bare exactly where every cast keeps its value
 * (sql/uncast.ts): T's e, of the domain app.e_domain over integer, under every chain of up to three casts, each to e's
 * domain, to integer, to another domain over integer, to bigint or to numeric, equal to a literal, stated of T's read,
 * of a fenced derived table's output the reader's conjunct is moved beneath the fence through, or in the ON of T's LEFT
 * JOIN, which no level's WHERE holds, is bound as `e = 7`,
 * a seek of T at e alone, where no cast is the conversion to numeric, and otherwise keeps its casts as written, no
 * binding of e, since PostgreSQL reads the converted value whole (PostgreSQL 19.0's EXPLAIN over a B-tree of a
 * domain-typed column: `c::d2 = $1`, `(c::text)::d1 = $1` and `n::int8 = $1` of an int4 n a sequential scan, `c = $1`
 * an index scan, through the base type's and the cross-type integer operators alike).
 */
export const aComparisonOfAColumnUnderCastsComparesItBareExactlyWhereEveryCastKeepsItsValue =
	property.exhaust(
		finite((source) => {
			const steps = Array.from({ length: source.draw(int(0, 3)) }, () =>
				source.draw(element(castSteps))
			)
			const value = source.draw(element(["integer", "other", "derived"] as const))
			/** A derived table's output beside a fenced one is a join of the two, no comparison of e beneath the fence. */
			const place = source.draw(
				element(
					value === "derived"
						? (["level", "joined"] as const)
						: (["level", "fenced", "joined"] as const)
				)
			)
			return { steps, value, place }
		}),
		{
			needs: {},
			situations: [
				"read through a fence's output",
				"stated in a LEFT JOIN's ON",
				"compared with a value of the other domain",
				"compared with a derived table's output of the other domain",
				"a cast to another domain beside an integer, its CHECK judged",
				"the bare column",
				"a cast to the column's own domain",
				"a domain's relabel to its base",
				"a cast to another domain over its base",
				"a widening",
				"a conversion",
				"a conversion under a cast that keeps the value"
			],
			check:
				(
					_,
					c: Case<
						| "read through a fence's output"
						| "stated in a LEFT JOIN's ON"
						| "compared with a value of the other domain"
						| "compared with a derived table's output of the other domain"
						| "a cast to another domain beside an integer, its CHECK judged"
						| "the bare column"
						| "a cast to the column's own domain"
						| "a domain's relabel to its base"
						| "a cast to another domain over its base"
						| "a widening"
						| "a conversion"
						| "a conversion under a cast that keeps the value"
					>
				) =>
				({ steps, place, value }) =>
					Effect.sync(() => {
						const statement = castChainStatement(steps, place, value)
						const text = printStatement(statement)
						const bound = bindSelect(statement, new AdviceScope(), catalog)
						const printed = printStatement(bound.statement)
						const sought = Arr.map(
							Arr.filter(planRequests(bound.plan), (r) => r.relation === "T"),
							(r) => Arr.map(keysInOrder(r.keys), (k) => keyTermText(k.column))
						)
						if (keepsValue(steps, value)) {
							assert.ok(
								(value === "integer"
									? regex('"e" = 7')
									: value === "other"
										? regex('"e" = \\$1')
										: regex('"e" = "r\\d+"\\."v"')
								).test(printed),
								`e compared bare\n${text}\n${printed}`
							)
							assert.deepEqual(sought, [["e"]], `T sought at e alone, no expression of it\n${text}`)
						} else {
							assert.ok(
								Str.includes(Arr.contains(steps, "converted") ? "::numeric" : '"e_other"')(printed),
								`the cast kept as written\n${printed}`
							)
							assert.ok(
								!Arr.some(sought, (keys) => Arr.contains(keys, "e")),
								`a converted e is no binding of e, which PostgreSQL reads whole\n${text}`
							)
						}
						const converted = steps.indexOf("converted")
						c.noteAll([
							...(place === "fenced" ? (["read through a fence's output"] as const) : []),
							...(place === "joined" ? (["stated in a LEFT JOIN's ON"] as const) : []),
							...(value === "other"
								? (["compared with a value of the other domain"] as const)
								: []),
							...(value === "derived"
								? (["compared with a derived table's output of the other domain"] as const)
								: []),
							...(value === "integer" && Arr.contains(steps, "other")
								? (["a cast to another domain beside an integer, its CHECK judged"] as const)
								: []),
							...(steps.length === 0 ? (["the bare column"] as const) : []),
							...(steps.includes("own") ? (["a cast to the column's own domain"] as const) : []),
							...(steps.includes("base") ? (["a domain's relabel to its base"] as const) : []),
							...(steps.includes("other")
								? (["a cast to another domain over its base"] as const)
								: []),
							...(steps.includes("widened") ? (["a widening"] as const) : []),
							...(converted >= 0 ? (["a conversion"] as const) : []),
							...(converted >= 0 && Arr.some(steps.slice(converted + 1), (s) => s !== "converted")
								? (["a conversion under a cast that keeps the value"] as const)
								: [])
						])
					}),
			oracle: {
				kind: "specification",
				name: "PostgreSQL 19.0's casts of a domain-typed column, each keeping its value or converting it, and its operator resolution from the operands' base types"
			},
			box: "every chain of up to three casts of a domain-typed column over integer: to its domain, its base, another domain over its base, bigint, numeric; compared in T's level, through a fenced derived table's output or in T's LEFT JOIN's ON",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/sql/uncast.ts",
					original:
						"\t\t\t(column) => typesOf(column)?.own ?? delivered(column, within, typedWithin, sameTypeRef)\n",
					replacement: "\t\t\t(column) => typesOf(column)?.own\n",
					why: "A derived table's output is typed at nothing: metis's ops read compares `number::<the stage domain>` with r37.c106, an output delivering a stage, and keeps the CoerceToDomain PostgreSQL reads whole, its read of __stored_6r73zmaei2 never sought at number."
				},
				{
					file: "packages/engine/src/sql/uncast.ts",
					original: "\t\tcatalog.domainContains(to, column.own) ||\n",
					replacement: "\t\ttrue ||\n",
					why: "A cast to a domain whose CHECK the column's own type does not imply is dropped beside a value of another type: `e::app.e_other = 7` compared as `e = 7`, where a stored e that app.e_other refuses raises 23514 in the written comparison and reads as a match in the bare one."
				},
				{
					file: "packages/engine/src/sql/uncast.ts",
					original: "\t\t\tcompared.every((t) => sameTypeRef(t, to)))\n",
					replacement: "\t\t\tfalse)\n",
					why: "A cast to the domain the equality's other side is typed at is kept: metis's ops read of __stored_6r73zmaei2 at `number::<the stage domain> = <a stage>`, a CoerceToDomain PostgreSQL reads whole, where a value the domain refuses equals no stage."
				},
				{
					file: "packages/engine/src/sql/uncast.ts",
					original: "\treturn f !== undefined && t !== undefined && t > f\n",
					replacement: "\treturn false\n",
					why: "An integer widening is kept: `n::bigint = $1` of an int4 n, an int48 conversion PostgreSQL reads whole, where the cross-type operator compares n bare at its index."
				},
				{
					file: "packages/engine/src/sql/uncast.ts",
					original:
						"\t\treturn inner !== undefined && keepsValue(inner.types, e.type, catalog, compared)\n",
					replacement: "\t\treturn inner !== undefined\n",
					why: "A conversion is dropped: `e::numeric = 7` compared as `e = 7`, another comparison than the one written wherever a cast changes a value (a numeric typmod's rounding, a narrowing)."
				},
				{
					file: "packages/engine/src/sql/bind.ts",
					original: "where.flatMap((c) => read(c, fixes)).map(compared)",
					replacement: "where.flatMap((c) => read(c, fixes))",
					why: 'A level\'s conjunct the binding moves beneath a fence reads the column through the output\'s cast as written: `"t"."e"::<its own domain> = 7` in the fenced query, and metis\'s ops read of __stored_6r73zmaei2 at `number::<the stage domain> = <a stage>`, a CoerceToDomain PostgreSQL reads whole.'
				},
				{
					file: "packages/engine/src/sql/bind.ts",
					original:
						"\treturn { ...uncast, statement: new Transform(uncast.hooks).statement(statement) }\n",
					replacement: "\treturn { ...uncast, statement }\n",
					why: 'Only a level\'s WHERE is compared bare: a LEFT JOIN\'s ON, which the binding reads as its right side\'s own conditions and never hoists into a level, keeps `"t"."e"::<its own domain> = 7`, a CoerceToDomain PostgreSQL reads whole, and T is read whole beside it where it is sought at e.'
				}
			]
		}
	)

/**
 * A cast to the type an equality's other side is typed at compares the column bare only where it is to a domain over
 * the column's base (sql/uncast.ts keepsValue): T's g, a double precision, cast to integer and equal to a value typed
 * integer, a placeholder or a literal, keeps its cast as written and binds no g, since the cast rounds g, and a g of
 * 1.5 equals 2 rounded where the bare g, which PostgreSQL compares with the integer read as a double, does not.
 */
export const aCastThatConvertsTheColumnIsKeptBesideAValueOfTheTypeItConvertsTo = property.exhaust(
	finite(boolean),
	{
		needs: {},
		situations: ["compared with a placeholder", "compared with a literal"],
		check:
			(_, c: Case<"compared with a placeholder" | "compared with a literal">) => (placeholder) =>
				Effect.sync(() => {
					c.note(placeholder ? "compared with a placeholder" : "compared with a literal")
					const bound = bindSelect(roundedStatement(placeholder), new AdviceScope(), catalog)
					const printed = printStatement(bound.statement)
					assert.ok(
						Str.includes('"g"::integer')(printed),
						`the rounding kept as written\n${printed}`
					)
					assert.ok(
						!Arr.some(
							Arr.filter(planRequests(bound.plan), (r) => r.relation === "T"),
							(r) => Arr.some(keysInOrder(r.keys), (k) => keyTermText(k.column) === "g")
						),
						`a rounded g is no binding of g\n${printed}`
					)
				}),
		oracle: {
			kind: "postgresql",
			name: "PostgreSQL 19's cast of a double precision to integer (dtoi4), rounding to nearest, and its comparison of a double precision with an integer, through the integer read as a double precision"
		},
		box: "T's g, a double precision, cast to integer, equal to $1 or the literal 2, each typed integer",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/uncast.ts",
				original: "\t\t(held !== undefined &&\n\t\t\tsameTypeRef(held, column.base) &&\n",
				replacement: "\t\t(",
				why: "A cast to any type the other side is typed at is dropped: `g::integer = $1` of a double precision g compared as `g = $1::integer`, which reads a g of 1.5 as no match of 2 where the written rounding matches it."
			}
		]
	}
)

/**
 * A world view's reader binds T's read where PostgreSQL reads the conjunct it pushes past the view's barrier as T's e
 * (sql/bind.ts relabeled): the view delivers e under every chain of up to three casts, each to e's domain, to integer, to
 * another domain over integer, to bigint or to numeric, as `x`, which the installed text states and grizzle never
 * rewrites; its reader at `x = 7`, or at `x > 7`, seeks T at e alone exactly where each cast is one PostgreSQL makes no
 * node of or relabels, an equality's binding of e and a range of it alike (sql/bind.ts keyOf, rangedKeyOf), and
 * otherwise binds no e, since PostgreSQL reads the converted value whole (its read asks an index of the cast's
 * expression, a computed key). No level's uncasting reaches the pushed conjunct (sql/uncast.ts), so a range reaches its
 * key through the casts here alone: a level's range of a cast of e is compared bare before its binding.
 */
export const aWorldReaderBindsTheColumnExactlyWherePostgreSQLReadsThePushedConjunctAsTheColumn =
	property.exhaust(
		finite((source) => ({
			steps: Array.from({ length: source.draw(int(0, 3)) }, () => source.draw(element(castSteps))),
			comparison: source.draw(element(worldComparisons))
		})),
		{
			needs: {},
			situations: [
				"the bare column",
				"a cast to the column's own domain",
				"a domain's relabel to its base",
				"a relabel's base cast back to the domain",
				"a conversion",
				"an equality",
				"a range"
			],
			check:
				(
					_,
					c: Case<
						| "the bare column"
						| "a cast to the column's own domain"
						| "a domain's relabel to its base"
						| "a relabel's base cast back to the domain"
						| "a conversion"
						| "an equality"
						| "a range"
					>
				) =>
				({ steps, comparison }) =>
					Effect.sync(() => {
						const read = castWorldRead(steps, comparison)
						const text = printStatement(read.statement)
						const bound = bindSelect(read.statement, new AdviceScope(), read.catalog)
						const body = bound.statement.body
						const sources: ReadonlyArray<string> =
							body.kind === "core" ? Arr.map(body.from, (item) => item.kind) : []
						assert.deepEqual(
							sources,
							["view"],
							`the world view's read is bound as a view, no logical table left in the bound statement\n${text}`
						)
						const sought = Arr.map(
							Arr.filter(planRequests(bound.plan), (r) => r.relation === "T"),
							(r) => Arr.map(keysInOrder(r.keys), (k) => keyTermText(k.column))
						)
						if (readsAsColumn(steps)) {
							assert.deepEqual(sought, [["e"]], `T sought at e alone, no expression of it\n${text}`)
						} else {
							assert.ok(
								!Arr.some(sought, (keys) => Arr.contains(keys, "e")),
								`a converted e is no binding of e, which PostgreSQL reads whole\n${text}`
							)
						}
						const at = steps.indexOf("base")
						c.noteAll([
							comparison === "equality" ? "an equality" : "a range",
							...(steps.length === 0 ? (["the bare column"] as const) : []),
							...(steps.includes("own") ? (["a cast to the column's own domain"] as const) : []),
							...(at >= 0 ? (["a domain's relabel to its base"] as const) : []),
							...(at >= 0 && steps.slice(at).includes("own")
								? (["a relabel's base cast back to the domain"] as const)
								: []),
							...(Arr.some(steps, (s) => s === "other" || s === "widened" || s === "converted")
								? (["a conversion"] as const)
								: [])
						])
					}),
			oracle: {
				kind: "specification",
				name: "PostgreSQL 19.0's casts of a domain-typed column, each no node, a relabel or a conversion, as its EXPLAIN reads them"
			},
			box: "every chain of up to three casts of a domain-typed column over integer a world view delivers: to its domain, its base, another domain over its base, bigint, numeric; its reader at an equality or a range",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/sql/bind.ts",
					original: '\tif (sameTypeRef(e.type, inner.at === "own" ? pg.own : pg.base)) {\n',
					replacement: "\tif (sameTypeRef(e.type, pg.own)) {\n",
					why: "A domain's relabel to its base cast back up to the domain is read as the column, where PostgreSQL judges the domain's CHECK on the value, a CoerceToDomain no index matching strips: the binder seeks a read PostgreSQL scans whole."
				},
				{
					file: "packages/engine/src/sql/bind.ts",
					original:
						'\treturn sameTypeRef(e.type, pg.base) ? { ref: inner.ref, at: "base" } : undefined\n',
					replacement: "\treturn undefined\n",
					why: "A domain's relabel to its base is no binding of the column, where PostgreSQL strips the RelabelType and seeks the column's B-tree: a world view's keyed read is the missed-index internal compiler error."
				},
				{
					file: "packages/engine/src/sql/bind.ts",
					original: "\tconst ref = relabeled(e, alias, table)?.ref\n",
					replacement:
						'\tconst ref = e.kind === "column" && e.table === alias ? { column: e.column } : undefined\n',
					why: "A cast to the column's own type, of which PostgreSQL's parser makes no node, is no binding: the world-model's Share read at `user::<its own text domain> = $1`, pushed past its world view's barrier, is the missed-index internal compiler error."
				},
				{
					file: "packages/engine/src/sql/bind.ts",
					original: '\t\t\t\t\t\t\t\tkind: "view",\n\t\t\t\t\t\t\t\tview: this.#world(',
					replacement: '\t\t\t\t\t\t\t\tkind: "table",\n\t\t\t\t\t\t\t\ttable: this.#world(',
					why: "A world view's read bound as the logical table it was: the bound statement holds a `table`, which the binding's output states none of, its view's instance read by the arm the binding alone was to make every read of."
				},
				{
					file: "packages/engine/src/sql/bind.ts",
					original: '\tconst bound = keyOf(e, alias, table, undefined, "keys")\n',
					replacement: '\tconst bound = keyOf(e, alias, undefined, undefined, "keys")\n',
					why: "A range judges its key apart from a binding: the reader's `x > 7` pushed past the barrier ranges e's cast to its base, or to its own domain, as a computed key, a B-tree of the cast asked, an index more, where PostgreSQL reads the range through e's own B-tree."
				}
			]
		}
	)

/**
 * An arm proven empty is pruned only where it reads no placeholder (sql/bind.ts unplanned): a reader at `tag = 1` of a
 * union whose tag-0 arm reads no placeholder prunes that arm, the other read alone; at `tag = 0` the tag-1 arm, which
 * reads $1 and nothing else in the statement does, stays in the text read `WHERE false` beside $1, so $1 is
 * a slot the text uses, as every placeholder of a statement is.
 */
export const anArmProvenEmptyIsPrunedOnlyWhereItReadsNoPlaceholder = property.exhaust(
	finite((source) => source.draw(element([0, 1] as const))),
	{
		needs: {},
		situations: [
			"the arm reading no placeholder pruned",
			"the arm reading $1 kept, read WHERE false"
		],
		check:
			(
				_,
				c: Case<
					"the arm reading no placeholder pruned" | "the arm reading $1 kept, read WHERE false"
				>
			) =>
			(tag) =>
				Effect.sync(() => {
					const statement = bindSelect(
						taggedUnionStatement(tag),
						new AdviceScope(),
						catalog
					).statement
					const printed = printStatement(statement)
					if (tag === 1) {
						c.note("the arm reading no placeholder pruned")
						assert.ok(!holdsSetOperation(statement), `the tag-0 arm is pruned\n${printed}`)
						return
					}
					c.note("the arm reading $1 kept, read WHERE false")
					assert.deepEqual(
						placeholdersRead(statement),
						[1],
						`$1 stays a slot the text uses\n${printed}`
					)
					assert.ok(readsNoRow(statement), `the tag-1 arm reads WHERE false\n${printed}`)
				}),
		oracle: {
			kind: "specification",
			name: "every placeholder of a statement is a slot its text uses"
		},
		box: "a reader of a two-armed tagged union at each tag",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					"const unplanned = <B extends OperandBody>(b: B): B | typeof noRow =>\n\treadsPlaceholder(b) ? beneathEmpty(b) : noRow\n",
				replacement:
					"const unplanned = <B extends OperandBody>(b: B): B | typeof noRow =>\n\treadsPlaceholder(b) ? noRow : noRow\n",
				why: "An arm proven empty is pruned though it reads a placeholder: the tag-1 arm's $1, which nothing else reads, leaves the text, a parameter slot it no longer uses, which PostgreSQL cannot type."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\treturn [(value ? or : and)([constant, read])]\n",
				replacement: "\treturn [or([constant, read])]\n",
				why: "The tag-1 arm proven empty is read `false OR num_nonnulls($1) >= 0`, which PostgreSQL folds to true: the arm reads every row of T, a wrong answer, where its WHERE false read none."
			}
		]
	}
)

/** Where a condition the binding reads as true stands, and whether it reads $1 (foldedTrueStatement). */
type FoldedTrueSituation =
	| "folded by its binding, reading $1"
	| "folded by its binding, reading no placeholder"
	| "pushed into every arm, reading $1"
	| "pushed into every arm, reading no placeholder"

/**
 * A condition the binding reads as true keeps every placeholder it reads, stated as true beside them (sql/bind.ts
 * foldedText): T's `e = 1 OR a = $1` read at its binding's `e = 1`, `1 = 1 OR a = $1`, and a reader's
 * `tag IN (0, 1) OR a = $1` pushed into each arm of a tagged union, each folding true, stand as
 * `true OR num_nonnulls($1) >= 0`, once in each level that read it, so $1, which nothing else in the statement reads, is
 * a slot the text uses, as every placeholder of a statement is, while PostgreSQL folds the disjunction to true and reads
 * no row by it; one that reads no placeholder is stated nowhere. The public programs' reds of S-LOWER and S-ATTACH: a
 * slot the statement declared and its text no longer used, which PostgreSQL cannot type.
 */
export const aConditionTheBindingReadsAsTrueKeepsEveryPlaceholderItReads = property.exhaust(
	finite((source) => ({
		at: source.draw(element(["binding", "pushed"] as const)),
		reads: source.draw(boolean)
	})),
	{
		needs: {},
		situations: [
			"folded by its binding, reading $1",
			"folded by its binding, reading no placeholder",
			"pushed into every arm, reading $1",
			"pushed into every arm, reading no placeholder"
		],
		check:
			(_, c: Case<FoldedTrueSituation>) =>
			({ at, reads }) =>
				Effect.sync(() => {
					const where = at === "binding" ? "folded by its binding" : "pushed into every arm"
					c.note(`${where}, ${reads ? "reading $1" : "reading no placeholder"}`)
					const statement = bindSelect(
						foldedTrueStatement(at, reads),
						new AdviceScope(),
						catalog
					).statement
					const printed = printStatement(statement)
					assert.deepEqual(
						[placeholdersRead(statement), trueOrReading(statement)],
						reads
							? [[1], at === "binding" ? ["true OR .."] : ["true OR ..", "true OR .."]]
							: [[], []],
						`each level that read the condition states it as true beside $1, and none where it reads no placeholder\n${printed}`
					)
				}),
		oracle: {
			kind: "specification",
			name: "every placeholder of a statement is a slot its text uses"
		},
		box: "T read at e = 1 beside e = 1 OR a = <$1 or 2>, and a reader of a two-armed tagged union at tag IN (0, 1) OR a = <$1 or 2>",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\tfoldedConstant(e) === true ? foldedText(true, [e]) : [e]\n",
				replacement: "\tfoldedConstant(e) === true ? [] : [e]\n",
				why: "The condition its binding folds true leaves the text with $1, which nothing else reads: a parameter slot the text no longer uses, which PostgreSQL cannot type."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\tfoldedConstant(e) === true ? foldedText(true, [e]) : [e]\n",
				replacement: "\tfoldedConstant(e) === true ? [e] : [e]\n",
				why: "The condition its binding folds true stays a filter, `1 = 1 OR a = $1` read again at each row the seek at e = 1 reaches."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					"\t\treturn {\n\t\t\t...body,\n\t\t\twhere: [...conjunctsOf(body.where), ...foldedText(true, [substituted])]\n\t\t}\n",
				replacement: "\t\treturn body\n",
				why: "The reader's conjunct every arm folds true leaves the text with $1, which nothing else reads: a parameter slot the text no longer uses, which PostgreSQL cannot type."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\treturn [(value ? or : and)([constant, read])]\n",
				replacement: "\treturn [and([constant, read])]\n",
				why: "The condition folded true is stated `true AND num_nonnulls($1) >= 0`, which PostgreSQL reads as the call's comparison, a qual it evaluates, where `true OR ..` it folds to true."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\treturn value ? [] : [constant]\n",
				replacement: "\t\treturn [constant]\n",
				why: "A condition folded true that reads no placeholder is stated `true`, a conjunct that says nothing, where it is stated nowhere."
			}
		]
	}
)

/**
 * A set operation every arm of which its own conditions prove empty is an empty read, never a refusal (sql/bind.ts
 * statedSetOp): its first arm read `WHERE false`, delivering its heading and no row, the other arms gone, as PostgreSQL
 * plans a Result of a false one-time filter. SWEEP-WRITE's six program reds on 40e581f and census 5's constant texts
 * died on the refusal.
 */
export const aSetOperationEveryArmOfWhichIsEmptyIsAnEmptyRead = property.exhaust(
	finite(() => "the union"),
	{
		needs: {},
		situations: ["a union every arm of which is empty"],
		check: (_, c: Case<"a union every arm of which is empty">) => () =>
			Effect.sync(() => {
				c.note("a union every arm of which is empty")
				const statement = bindSelect(emptyUnionStatement(), new AdviceScope(), catalog).statement
				assert.ok(
					readsNoRow(statement) && !holdsSetOperation(statement),
					`the union is its first arm read WHERE false\n${printStatement(statement)}`
				)
			}),
		oracle: { kind: "specification", name: "a set operation of empty arms has no row" },
		box: "one union of two arms each at b = 1 AND b = 2",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					"\treturn namedAs(b, setOver(b, s0 === undefined ? [beneathEmpty(b.arms[0])] : [s0, ...ss]))\n",
				replacement:
					'\treturn namedAs(b, setOver(b, s0 === undefined ? defect("a set operation every arm of which its own conditions prove empty") : [s0, ...ss]))\n',
				why: "A set operation every arm of which is empty is refused, as before: SWEEP-WRITE's program reads and the constant texts' installation die on the refusal."
			}
		]
	}
)

/**
 * A set operation its own conditions leave one arm of is that arm, sorted as the operation sorted and its outputs named
 * as the operation named them, whichever arm is kept (sql/bind.ts statedSetOp, namedAs, sortOver): a refusal guard's two
 * arms, one read `WHERE false`, sorted by rank then DETAIL, its first row (write/refusal.ts sourcedRefusalGuard). Its
 * ORDER BY reads the kept core's targets, as a core's ORDER BY reads its FROM, never the union's output names, which
 * PostgreSQL refuses there (42703) and the printer never prints (sql/scope.ts); its reader reads detail, which the second
 * arm names d2. S-ISO's guard of two arms, one folding false, died on the refusal.
 */
export const aSetOperationLeftOneArmIsThatArmSortedAndNamedAsTheOperation = property.exhaust(
	finite(boolean),
	{
		needs: {},
		situations: ["the first arm kept", "the second arm kept"],
		check: (_, c: Case<"the first arm kept" | "the second arm kept">) => (secondKept) =>
			Effect.sync(() => {
				c.note(secondKept ? "the second arm kept" : "the first arm kept")
				const statement = bindSelect(
					collapsedGuardStatement(secondKept),
					new AdviceScope(),
					catalog
				).statement
				assert.deepEqual(
					scopeEscapes(statement),
					[],
					"the guard reads each column where its level binds it"
				)
				const [sort, ...others] = nonEmpty(
					coreSorts(statement),
					"the guard's sorted read of its kept arm"
				)
				assert.deepEqual(
					[sort.sortedBy, others.length],
					[sort.targets, 0],
					`the kept arm sorts by its own targets, rank then the a\n${printStatement(statement)}`
				)
			}),
		oracle: {
			kind: "postgresql",
			name: "PostgreSQL 19's ORDER BY of a SELECT, read by its FROM, and of a set operation, by its outputs (parse_clause.c, analyze.c)"
		},
		box: "a CTE of a UNION ALL of one row over two reads of T, one read WHERE false, sorted by rank then detail, its first row",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					"\t\t\treturn this.body(text, env, name, { ...stated, orderBy: sortOver(stated.orderBy, b, text) })\n",
				replacement: "\t\t\treturn this.body(text, env, name, stated)\n",
				why: "The kept core keeps the union's ORDER BY over rank and detail, unqualified, which its level does not read: the printer refuses the statement (42703), as S-ISO's guard died."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					"\treturn namedAs(b, setOver(b, s0 === undefined ? [beneathEmpty(b.arms[0])] : [s0, ...ss]))\n",
				replacement:
					"\treturn setOver(b, s0 === undefined ? [beneathEmpty(b.arms[0])] : [s0, ...ss])\n",
				why: "The second arm kept names its outputs r2 and d2, so the guard's reader reads a detail the CTE does not hold."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\t\t\treturn to.targets[at]?.expr\n",
				replacement: "\t\t\t\treturn undefined\n",
				why: "The kept core's sort reads the union's output names as they stand, which its level does not read."
			}
		]
	}
)

/**
 * A level read `WHERE false` plans no read beneath it, a derived table's or its NOT EXISTS's, pulled up or fenced:
 * PostgreSQL makes the false level's join a dummy relation, so the advice names none of them (sql/bind.ts Binder core).
 */
export const aLevelReadWhereFalsePlansNoReadBeneathIt = property.exhaust(finite(boolean), {
	needs: {},
	situations: ["a pulled-up derived table", "a fenced derived table"],
	check: (_, c: Case<"a pulled-up derived table" | "a fenced derived table">) => (fenced) =>
		Effect.sync(() => {
			c.note(fenced ? "a fenced derived table" : "a pulled-up derived table")
			const bound = bindSelect(falseOverDerivedStatement(fenced), new AdviceScope(), catalog)
			assert.deepEqual(
				Arr.map(Arr.flatMap(bound.plan.levels, scannedItems), (i) => i.alias),
				[],
				`no read is planned beneath the false level\n${printStatement(bound.statement)}`
			)
		}),
	oracle: {
		kind: "postgresql",
		name: "PostgreSQL 19's dummy relation of a join under a constant-false qual (initsplan.c, joinrels.c)"
	},
	box: "a count over a derived table of T's rows with a NOT EXISTS of S, read WHERE false, pulled up or behind OFFSET 0",
	kept: [],
	kills: [
		{
			file: "packages/engine/src/sql/bind.ts",
			original:
				"\t\t\tconst entry = this.#apart(empty ? entryBeneathEmpty(logical) : logical, viewed)\n",
			replacement: "\t\t\tconst entry = this.#apart(logical, viewed)\n",
			why: "A fenced derived table beneath a false level keeps its reads: T's read and its NOT EXISTS of S are advised, r2 and r4, though PostgreSQL excludes the false level's lone entry before it plans its subquery."
		},
		{
			file: "packages/engine/src/sql/bind.ts",
			original: "\t\tconst marked = !(this.#scope instanceof ViewScope) && statesFalse(c.where)\n",
			replacement: "\t\tconst marked = false\n",
			why: "A level whose WHERE states false is read as a level of rows where no proof of its own empties it, a count outside a GROUP BY among them (emptyArm: an aggregate of no rows is one row): T's pulled-up read and S's under its NOT EXISTS are planned, r1 and r3, beneath the level PostgreSQL makes a dummy relation."
		}
	]
})

/**
 * An arm whose own WHERE folds false through its derived table's constant is empty, with no conjunct pushed (sql/bind.ts
 * throughConstants, emptyArm): of a union of two fenced tagged reads, each reading its tag `IN (1, 3, 4, 2)`, the tag-0
 * arm is pruned, the union its tag-1 arm alone, as PostgreSQL pulls the derived table up, folds `0 IN (1, 3, 4, 2)` and
 * plans no read of the arm (READYKEYS: the one fold pushedCore reads a pushed conjunct by).
 */
export const anArmWhoseWhereFoldsFalseThroughItsDerivedConstantIsEmpty = property.exhaust(
	finite(() => "the union"),
	{
		needs: {},
		situations: ["a fenced arm whose tag folds its WHERE false"],
		check: (_, c: Case<"a fenced arm whose tag folds its WHERE false">) => () =>
			Effect.sync(() => {
				c.note("a fenced arm whose tag folds its WHERE false")
				const statement = bindSelect(fencedTagsStatement(), new AdviceScope(), catalog).statement
				assert.ok(
					!holdsSetOperation(statement),
					`the tag-0 arm is pruned\n${printStatement(statement)}`
				)
			}),
		oracle: { kind: "specification", name: "PostgreSQL's fold of a pulled-up constant" },
		box: "one union of two fenced tagged reads",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\t\tconst where = throughConstants(b)\n",
				replacement: "\t\t\tconst where = b.where\n",
				why: "An arm's WHERE is read as written, its derived table's constants unread: the tag-0 arm's `w.tag IN (1, 3, 4, 2)` folds to nothing, the arm kept and its read advised where PostgreSQL plans none."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\t\t\t\tconstantFalse(where) ||\n",
				replacement: "",
				why: "A constant false arm is kept: the tag-0 arm's `w0.tag IN (1, 3, 4, 2)`, read through its derived table's `0::smallint` as `0 IN (1, 3, 4, 2)`, folds false and holds no contradictory class, so it stays its UNION's, its read advised where PostgreSQL plans none."
			}
		]
	}
)

/** Each place a read of T states an equality of its own columns (bind.fixtures.ts OwnEquality), as a situation. */
const ownEqualitySituation = {
	alone: "an equality of two columns alone",
	valued: "beside an equality of one with a value",
	negated: "beside an OR each arm of which holds a NOT of one's inequality with a value",
	rowed: "beside an OR each arm of which holds a row equality of one with a value",
	chained: "after an equality of one with a third column",
	listed: "after an IN list of one repeating a third column",
	probed: "a probe's equality of two columns",
	bound: "a probe's equality of its bound column",
	existing: "beside an EXISTS of S at one",
	excluded: "beside a NOT EXISTS of S at one"
} as const

/**
 * An equality of two of a read's own columns is the predicate of the partial index it asks exactly where its class holds
 * them alone, no value and no third member (sql/bind.ts derivedEquality): PostgreSQL derives such a class's one equality
 * again as stated (equivclass.c generate_base_implied_equalities_no_const), which proves the predicate, and holds a
 * class of a value as each member's equality with the value, and one of a third member as a chain of its members in
 * the order it meets them, which proves no predicate of the two where that order parts them. Over a whole read of T at
 * a = b alone, beside b's equality with $1, stated or held by every arm of an OR as `NOT (b <> $1)` or as an item of
 * `ROW(b, f) = ROW($1, $n)`, which PostgreSQL lifts to the top (prepqual.c find_duplicate_ors), each arm beside an
 * inequality no index holds, so the read is whole (sql/bind.ts Binder #armed `wholly`), and after b = f, stated or as
 * `b IN (f, f)`, over a probe of T at b by S's key at a = f or at a = b, and beside an EXISTS or a NOT EXISTS of
 * S at b, whose correlation is its sub-select's, a level of its own, which PostgreSQL holds in no class of T's (a
 * subplan's, or an anti join's clause, an outer join's: initsplan.c distribute_qual_to_rels): T's request's predicate
 * is a = b, a = f, or none.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const anEqualityOfAReadsOwnColumnsIsItsPredicateExactlyWhereItsClassHoldsThemAlone =
	property.exhaust(
		finite((source) => source.draw(element(ownEqualities))),
		{
			needs: {},
			situations: [
				"an equality of two columns alone",
				"beside an equality of one with a value",
				"beside an OR each arm of which holds a NOT of one's inequality with a value",
				"beside an OR each arm of which holds a row equality of one with a value",
				"after an equality of one with a third column",
				"after an IN list of one repeating a third column",
				"a probe's equality of two columns",
				"a probe's equality of its bound column",
				"beside an EXISTS of S at one",
				"beside a NOT EXISTS of S at one"
			],
			check:
				(_, c: Case<(typeof ownEqualitySituation)[keyof typeof ownEqualitySituation]>) => (place) =>
					Effect.sync(() => {
						c.note(ownEqualitySituation[place])
						const bound = bindSelect(ownEqualityStatement(place), new AdviceScope(), catalog)
						const derived = ownEqualityPredicate(place)
						const asked = Arr.flatMapNullishOr(
							Arr.filter(planRequests(bound.plan), (r) => r.relation === "T"),
							(r) => (r.rows.kind === "partial" ? r.rows.predicate.text : undefined)
						)
						assert.deepEqual(
							asked,
							derived === undefined ? [] : [derived],
							`T's request's predicate\n${printStatement(bound.statement)}`
						)
					}),
			oracle: {
				kind: "postgresql",
				name: "PostgreSQL 19's equivalence classes (equivclass.c generate_base_implied_equalities_no_const) and predicate proof (predtest.c)"
			},
			box: "T read whole at a = b beside each of nothing, b = $1, (NOT (b <> $1) AND f <> $2) OR (NOT (b <> $1) AND f <> $3), (ROW(b, f) = ROW($1, $2) AND e <> $4) OR (ROW(b, f) = ROW($1, $3) AND e <> $5), EXISTS (SELECT 1 FROM S WHERE s.k = t.b) and its NOT EXISTS, and after each of b = f and b IN (f, f), and probed at b by S's key at a = f or a = b",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/sql/bind.ts",
					original: "\t\t!classes.fixed.has(root) &&\n",
					replacement: "",
					why: "A class of a value is read as of the two columns alone: T read at a = b beside b = $1 asks the partial index at a = b, which PostgreSQL, holding a = $1 and b = $1 in its place, never proves."
				},
				{
					file: "packages/engine/src/sql/bind.ts",
					original:
						"\t\t[...classes.reads.keys()].filter((m) => classes.root(m) === root).length === 2\n",
					replacement: "\t\ttrue\n",
					why: "A class of a third member is read as of the two alone: T read at b = f AND a = b asks the partial index at a = b AND b = f, whose a = b PostgreSQL, holding the class as the chain b = f, f = a of its members in the order it meets them, never proves."
				},
				{
					file: "packages/engine/src/sql/bind.ts",
					original: '\t\t\t\t: x.kind === "binary" && (x.op === "=" || x.op === "<>")\n',
					replacement: '\t\t\t\t: x.kind === "binary" && x.op === "="\n',
					why: "A NOT of an inequality joins no class: T read at a = b beside (NOT (b <> $1) AND f <> $2) OR (NOT (b <> $1) AND f <> $3), whose common arm PostgreSQL holds at its top as b = $1 (clauses.c negate_clause, prepqual.c find_duplicate_ors), asks the partial index at a = b, which it never proves."
				},
				{
					file: "packages/engine/src/sql/bind.ts",
					original: "\t\t\t\t\t\t? pairEqualities(x.pairs)\n",
					replacement: "\t\t\t\t\t\t? []\n",
					why: "A row equality joins its rows' class alone: T read at a = b beside (ROW(b, f) = ROW($1, $2) AND e <> $4) OR (ROW(b, f) = ROW($1, $3) AND e <> $5), whose arms PostgreSQL holds as b = $1 AND f = $2 AND e <> $4 and b = $1 AND f = $3 AND e <> $5, their common b = $1 at its top, asks the partial index at a = b, which it never proves."
				},
				{
					file: "packages/engine/src/sql/bind.ts",
					original: "\t\t\t\t? x.list.map((item) => ({\n",
					replacement: "\t\t\t\t? x.list.slice(0, 0).map((item) => ({\n",
					why: "An IN list's items join no class: T read at b IN (f, f) AND a = b, which PostgreSQL holds as b = f AND f = a, its IN list's two equalities one, asks the partial index at a = b, which it never proves."
				},
				{
					file: "packages/engine/src/sql/bind.ts",
					original:
						"\t\t\t\t\t\tlevelClasses([...binds, ...own].flatMap(equalitiesIn), new Set([written]))\n",
					replacement: "\t\t\t\t\t\tlevelClasses(own.flatMap(equalitiesIn), new Set([written]))\n",
					why: "A probe's classes read none of its bindings: T probed at b by S's key at a = b asks the partial index at a = b, which PostgreSQL, holding the probe's parameter in b's class, a = $1 and b = $1 in its place, never proves."
				},
				{
					file: "packages/engine/src/sql/bind.ts",
					original: "\t\t\t(rowCondition(c, alias) || derivedEquality(c, alias, classes)) &&\n",
					replacement: "\t\t\trowCondition(c, alias) &&\n",
					why: "An equality of a read's own columns is no predicate: T read whole at a = b alone reads every row by a Seq Scan, where the partial index at a = b, which PostgreSQL proves by the equality it derives again, holds the rows it admits alone."
				},
				{
					file: "packages/engine/src/sql/bind.ts",
					original: "\tvisitLevelExpr(e, (x) => {\n\t\tconst stated: ReadonlyArray<Expr> =\n",
					replacement:
						"\t;((at: Expr, f: (x: Expr) => void) => visitExpr(at, { ...inertVisitor, expr: f }))(e, (x) => {\n\t\tconst stated: ReadonlyArray<Expr> =\n",
					why: "A sub-link's correlation joins its reader's classes: T read at a = b beside an EXISTS or a NOT EXISTS of S at b holds s.k in b's class, a value, and asks no partial index, reading every row by a Seq Scan, though PostgreSQL plans the EXISTS as a subplan and the NOT EXISTS as an anti join, neither of whose clauses joins a class of T's, and proves a = b by the equality as stated."
				}
			]
		}
	)

/** A read as the OR's property compares it: its scan's kind, and the columns its index search binds. */
interface ArmedRead {
	readonly kind: string
	readonly bound: ReadonlyArray<string>
}

/** Each shape an arm of T's OR takes (bind.fixtures.ts OrArm), as a situation. */
const orArmSituation = {
	keyed: "an arm of an equality of a column of many values",
	paired: "an arm of equalities of two columns of many values",
	ranged: "an arm of a range of a column of many values",
	filtered: "an arm of an equality beside one of a column no B-tree holds",
	unequal: "an arm of an equality beside an inequality",
	few: "an arm of an equality of a column of few values alone",
	existing: "an arm of an equality beside an EXISTS",
	volatile: "an arm of an equality beside one of a VOLATILE call",
	arrayed: "an arm of an = ANY of a sub-select's ARRAY(...)"
} as const

/**
 * An OR of a read's conditions is read through its arms exactly where one index holds each arm whole, its every
 * conjunct a condition of the index (sql/bind.ts Binder #armed, `wholly`), and whole else: the read is the UNION ALL of
 * a seek of each arm, an index scan of the arm's index, each later arm beside the arms before it excluded, and
 * PostgreSQL matches an index to each arm of an OR or uses none (indxpath.c generate_bitmap_or_paths), so an arm no
 * index serves leaves its OR a filter of every row, and one its index serves in part reads the rows its filter then
 * removes, which no page bound holds. An arm's sublink or VOLATILE call is its own conjunct's to judge: a VOLATILE
 * call no index condition reads, so its arm is its index's in part and its OR read whole; an EXISTS that reads no
 * column of T a gate its arm's seek evaluates once, so its arm is one seek of b's index; and a sub-select's ARRAY(...)
 * b is `= ANY` of an InitPlan its level fixes, which b's index seeks as it seeks a parameter's array, so its arm is one
 * seek, and a later arm's exclusion of either reads the sub-select again, its value the statement's. Over T read at an OR of two
 * arms, each b = $n, b = $n AND e = $m, e > $n, b = $n AND d = $m, b = $n AND e <> $m, f = $n, b = $n AND EXISTS
 * (SELECT 1 FROM S WHERE k = $m), b = $n AND e = app.drawn() (VOLATILE) or b = ANY (ARRAY(SELECT k FROM S)): T's items
 * are an index scan of each arm, in order, binding its columns and asking an index for each, where every arm is of the
 * first three or the last two, and one Seq Scan asking none else, S's sub-selects read on levels of their own; and a row
 * of T, each of its columns 0, 1 or NULL and each placeholder 0 or 1, beside S's one row at k = 1, is in exactly one
 * seek where the OR holds it, and in none else.
 *
 * The box is exhausted: its 81 ordered pairs of arms.
 */
export const anOrOfAReadsConditionsIsReadThroughItsArmsExactlyWhereOneIndexHoldsEachArmWhole =
	property.exhaust(
		finite((source) => [source.draw(element(orArms)), source.draw(element(orArms))] as const),
		{
			needs: {},
			situations: [
				"an arm of an equality of a column of many values",
				"an arm of equalities of two columns of many values",
				"an arm of a range of a column of many values",
				"an arm of an equality beside one of a column no B-tree holds",
				"an arm of an equality beside an inequality",
				"an arm of an equality of a column of few values alone",
				"an arm of an equality beside an EXISTS",
				"an arm of an equality beside one of a VOLATILE call",
				"an arm of an = ANY of a sub-select's ARRAY(...)",
				"every arm one index's whole, a UNION ALL of its arms",
				"an arm no index holds whole, the read whole"
			],
			check:
				(
					_,
					c: Case<
						| (typeof orArmSituation)[keyof typeof orArmSituation]
						| "every arm one index's whole, a UNION ALL of its arms"
						| "an arm no index holds whole, the read whole"
					>
				) =>
				(arms) =>
					Effect.sync(() => {
						c.note(orArmSituation[arms[0]])
						c.note(orArmSituation[arms[1]])
						const searches = Arr.flatMapNullishOr(arms, orArmSearch)
						const armed = searches.length === arms.length
						c.note(
							armed
								? "every arm one index's whole, a UNION ALL of its arms"
								: "an arm no index holds whole, the read whole"
						)
						const bound = bindSelect(armedStatement(arms), new AdviceScope(), catalog)
						const printed = printStatement(bound.statement)
						/** T's items, not S's, which its sub-selects read on levels of their own. */
						const sAliases = readAliasesOf(bound.statement, "s")
						const items = Arr.filter(
							Arr.flatMap(bound.plan.levels, scannedItems),
							(item) => !sAliases.has(item.alias)
						)
						const reads = Arr.flatMap(items, (item): ReadonlyArray<ArmedRead> => {
							switch (item.scan.kind) {
								case "index":
								case "bitmap":
									return [{ kind: item.scan.kind, bound: item.scan.bound }]
								case "seq":
								case "tid":
								case "catalog":
									return [{ kind: item.scan.kind, bound: [] }]
								case "rows":
								case "produced":
									return []
							}
						})
						assert.deepEqual(
							reads,
							armed
								? Arr.map(searches, (columns): ArmedRead => ({ kind: "index", bound: columns }))
								: [{ kind: "seq", bound: [] }],
							`T's read is ${armed ? "a UNION ALL of its arms" : "whole"}\n${printed}`
						)
						assert.deepEqual(
							Arr.map(
								Arr.filter(planRequests(bound.plan), (r) => r.relation === "T"),
								(r) => r.relation
							),
							armed ? ["T", "T"] : [],
							`T's requests, one for each arm\n${printed}`
						)
						const seeks = seeksOf(bound.statement)
						const condition = armedCondition(arms)
						for (const row of armRows) {
							for (const params of armParams) {
								const held = Arr.filter(seeks, (seek) =>
									Arr.every(seek, (c) => armHeld(c, row, params) === true)
								).length
								assert.equal(
									held,
									armHeld(condition, row, params) === true ? 1 : 0,
									`${Formatter.format(row)} under ${Arr.join(Arr.map(params, String), ", ")}: in ${String(held)} seeks\n${printed}`
								)
							}
						}
					}),
			oracle: {
				kind: "postgresql",
				name: "PostgreSQL 19's match of an index path to each arm of an OR, or none (indxpath.c generate_bitmap_or_paths, build_paths_for_OR)"
			},
			box: "T read at an OR of two arms, each of b = $n, b = $n AND e = $m, e > $n, b = $n AND d = $m, b = $n AND e <> $m, f = $n, b = $n AND EXISTS (SELECT 1 FROM S WHERE k = $m), b = $n AND e = app.drawn() and b = ANY (ARRAY(SELECT k FROM S))",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/sql/bind.ts",
					original: '\t\t\t(c.array.kind === "array" || !opaque(c.array)) &&\n',
					replacement: "\t\t\t!opaque(c.array) &&\n",
					why: "An `= ANY` of an ARRAY sublink is opaque, no binding: the arrayed arm, b among S's k, binds nothing, so the OR is a filter of T read whole where each arm seeks b's index."
				},
				{
					file: "packages/engine/src/sql/bind.ts",
					original: "\t\t\t\t\t.filter(wholly(conjuncts))\n",
					replacement: "\t\t\t\t\t.filter(throughIndex)\n",
					why: "An arm its index serves in part is served: T read at (b = $1 AND d = $2) OR b = $3 is two index scans of b's index, the first of which reads every row at b = $1 that d = $2 then removes, rows no page bound holds. Btrecordcmp's Allen mask, two arms an `A <@ B` search beside its filters and a third `A << B`, was read so through a BitmapOr: 132 pages, past the 14 of its bound, with every table skewed, the `<<` arm alone 17781 of its 20000 TIDs over 126 index pages."
				},
				{
					file: "packages/engine/src/sql/bind.ts",
					original:
						"\t\tthroughIndex(access) && conjuncts.every((c) => answered(access).includes(c))\n",
					replacement:
						"\t\tthroughIndex(access) && conjuncts.some((c) => answered(access).includes(c))\n",
					why: "An arm is held whole where its index holds one conjunct of it: T read at (b = $1 AND e <> $2) OR b = $3 is two index scans of b's index, the first of which reads every row at b = $1 that e <> $2 then removes."
				},
				{
					file: "packages/engine/src/sql/bind.ts",
					original: "\t\t\treturn isNonEmpty(served) && served.length === arms.length\n",
					replacement: "\t\t\treturn isNonEmpty(served)\n",
					why: "An OR is read by the arms an index serves: T read at b = $1 OR f = $2 is an index scan of b's index alone, which never finds the rows at f = $2, PostgreSQL matching an index to each arm of an OR or using none (indxpath.c generate_bitmap_or_paths)."
				},
				{
					file: "packages/engine/src/sql/bind.ts",
					original:
						"\t\t\t\t\t\t\t\t...served.slice(0, at).map((before) => excludedArm(before.conjuncts))\n",
					replacement: "",
					why: "An OR's later arm reads the rows of the arms before it again: T read at b = $1 OR b = $2, at $1 = $2 = 0, reads the row at b = 0 in both seeks, twice, where the OR holds it once."
				},
				{
					file: "packages/engine/src/sql/bind.ts",
					original: 'not({ kind: "isTrue", expr: allOf(arm) })\n',
					replacement: "not(allOf(arm))\n",
					why: "A later arm excludes the arms before it by their NOT: T read at b = $1 OR e > $2 reads a row of b NULL and e = 1, at $2 = 0, in no seek, its first arm NULL there and the NOT of it NULL, where the OR holds it by its second arm."
				},
				{
					file: "packages/engine/src/sql/bind.ts",
					original: '\tc.kind === "or" ? c.args.map((arm) => conjunctsOf([arm])) : []\n',
					replacement:
						'\tc.kind === "or" && !opaque(c) ? c.args.map((arm) => conjunctsOf([arm])) : []\n',
					why: "An OR holding a sublink is read whole: T read at b = $1 OR b = ANY (ARRAY(SELECT k FROM S)) is a Seq Scan of every row, where its arms are two seeks of b's index, the ARRAY(...) an InitPlan its level fixes, read as a parameter's array is."
				}
			]
		}
	)

/** Each first seek of a read of T beside its OR (bind.fixtures.ts ArmSeek), as a situation. */
const armSeekSituation = {
	equal: "a seek at an equality of a column of many values, no key",
	placeholders: "a seek at a membership of one placeholder written twice",
	literals: "a seek at a membership of one literal written twice",
	key: "a key lookup"
} as const

/**
 * A seek whose equalities hold no key reads its OR through the OR's arms, its equalities beside each (sql/bind.ts
 * besideArms): each arm's index search answers the seek's equalities and the arm alike, where a seek of the equalities
 * alone reads the OR again in a filter of every row its equalities find (S-ATTACH-M fz2-find1: an Index Only Scan by
 * `tick_0 = ANY ('{1,1,1}')`, its filter the OR of an Allen mask's arms, about 22 rows filtered a probe). A membership
 * of one placeholder or one literal written twice is that value's equality (sql/build.ts isIn), the seek the arms stand
 * beside. A key lookup, which finds one row at most, keeps its OR a filter, and so does a seek one of whose arms binds a
 * text of no byte bound and no digest, whose lookup beside the seek's equalities, which hold no key, the index engine
 * refuses (requests.ts undigestedTexts): qti-pie's upkeep of MatchedTitle, LangValue read at its package, path and
 * start beside an OR binding its value, which 892a195c refused as UnrepresentableKey. Over T read at b = $3,
 * b IN ($3, $3) or b IN (0, 0) beside an OR of two arms, each e = $n, e > $n or x = $n, x such a text: T's items are an
 * index scan of each arm binding b and e where no arm binds x, one index scan of b where one does; at a = $3 one index
 * scan of a; and a row of T, each of its columns 0, 1 or NULL and each placeholder 0 or 1, is in exactly one seek where
 * the read holds it, and in none else.
 *
 * The box is exhausted: its 36 seeks and ordered pairs of arms.
 */
export const aSeekWhoseEqualitiesHoldNoKeyReadsItsOrThroughTheOrsArmsItsEqualitiesBesideEach =
	property.exhaust(
		finite(
			(source) =>
				[
					source.draw(element(armSeeks)),
					[source.draw(element(soughtArms)), source.draw(element(soughtArms))] as const
				] as const
		),
		{
			needs: {},
			situations: [
				"a seek at an equality of a column of many values, no key",
				"a seek at a membership of one placeholder written twice",
				"a seek at a membership of one literal written twice",
				"a key lookup",
				"an arm binding a text of no byte bound, its OR a filter"
			],
			check:
				(
					_,
					c: Case<
						| (typeof armSeekSituation)[keyof typeof armSeekSituation]
						| "an arm binding a text of no byte bound, its OR a filter"
					>
				) =>
				([seek, arms]) =>
					Effect.sync(() => {
						c.note(armSeekSituation[seek])
						const texted = arms.includes("text")
						if (texted && seek !== "key") {
							c.note("an arm binding a text of no byte bound, its OR a filter")
						}
						const bound = bindSelect(soughtStatement(seek, arms), new AdviceScope(), catalog)
						const printed = printStatement(bound.statement)
						const items = Arr.flatMap(bound.plan.levels, scannedItems)
						const reads = Arr.flatMap(items, (item): ReadonlyArray<ArmedRead> => {
							switch (item.scan.kind) {
								case "index":
								case "bitmap":
									return [{ kind: item.scan.kind, bound: item.scan.bound }]
								case "seq":
								case "tid":
								case "catalog":
									return [{ kind: item.scan.kind, bound: [] }]
								case "rows":
								case "produced":
									return []
							}
						})
						assert.deepEqual(
							reads,
							seek === "key"
								? [{ kind: "index", bound: ["a"] }]
								: texted
									? [{ kind: "index", bound: ["b"] }]
									: [
											{ kind: "index", bound: ["b", "e"] },
											{ kind: "index", bound: ["b", "e"] }
										],
							`T's read ${seek === "key" ? "is its key's lookup" : texted ? "is one seek, its OR a filter" : "is a UNION ALL of its arms"}\n${printed}`
						)
						const seeks = seeksOf(bound.statement)
						const condition = soughtHeld(seek, arms)
						for (const row of armRows) {
							for (const at of assignments(3, [0, 1])) {
								const held = Arr.filter(seeks, (s) =>
									Arr.every(s, (x) => armHeld(x, row, at) === true)
								).length
								assert.equal(
									held,
									armHeld(condition, row, at) === true ? 1 : 0,
									`${Formatter.format(row)} under ${Arr.join(Arr.map(at, String), ", ")}: in ${String(held)} seeks\n${printed}`
								)
							}
						}
					}),
			oracle: {
				kind: "postgresql",
				name: "PostgreSQL 19's match of an index path to each arm of an OR (indxpath.c generate_bitmap_or_paths) and its IN list of one value (parse_expr.c transformAExprIn)"
			},
			box: "T read at b = $3, b IN ($3, $3), b IN (0, 0) or a = $3 beside an OR of two arms, each e = $n, e > $n or x = $n",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/sql/bind.ts",
					original: "\t\t\t\t: besideEach()\n",
					replacement: "\t\t\t\t: { arms: () => false, conjuncts: [] }\n",
					why: "A seek offers no arms: T read at b = $3 beside e = $1 OR e > $2 is one index scan of b, whose filter reads the OR at every row at b = $3, where each arm's search answers b and e (fz2-find1's Index Only Scan by tick_0, the OR of an Allen mask's arms its filter)."
				},
				{
					file: "packages/engine/src/sql/bind.ts",
					original: "\t\t\treturn holdsKey(table, new Set(access.eq.map((b) => b.column)))\n",
					replacement: "\t\t\treturn false\n",
					why: "A key lookup offers its arms: T read at a = $3 beside e = $1 OR e > $2 is two seeks of a's key, each reading the one row at a = $3 again, where one lookup finds it."
				},
				{
					file: "packages/engine/src/sql/bind.ts",
					original: "\t\t\t\t\t.filter((reached) => representable(table, reached))\n",
					replacement: "",
					why: "An arm whose lookup binds a text of no byte bound is read: T read at b = $3 beside x = $1 OR e > $2 is a seek of b and x, whose lookup the index engine refuses as UnrepresentableKey (undigestedText), b no key, where the OR stays the filter it was (qti-pie's upkeep of MatchedTitle at 892a195c)."
				},
				{
					file: "packages/engine/src/sql/build.ts",
					original:
						'\t\t\t...distinctConjuncts(items, (e) => e.kind !== "literal" && e.kind !== "param").slice(1)\n',
					replacement: "\t\t\t...items.slice(1)\n",
					why: "A membership keeps every item: T read at b IN ($3, $3) beside e = $1 OR e > $2 binds b's membership, which no seek's arms stand beside, and its OR is a filter of every row the membership finds."
				}
			]
		}
	)

/** Each filter of the take (bind.fixtures.ts WalkFilter), as a situation. */
const walkSituation = {
	none: "a take walked whole, no condition its filter",
	held: "a take walked through the partial index of its filter",
	unheld: "a walk no condition bounds beside its filter, T read whole",
	exists: "a walk no condition bounds beside an EXISTS, T read whole",
	started: "a take walked from its bound beside its filter",
	paged: "a page walked from its seek beside its filter",
	keyed: "a take walked at its equality beside its filter",
	point: "a walk split around a point, each seek taking its rows",
	points: "a walk split around two points, each seek taking its rows",
	bounded: "a walk from its bound split around a point, each seek taking its rows",
	beside: "a walk split around a point beside a filter, each seek reading it",
	arms: "a walk read by the arms of its OR, each seek taking its rows",
	distinct: "a DISTINCT level's range split around a point, no seek taking"
} as const

/**
 * A take whose walk its level's conditions filter reads its entries through no filter where a split takes them, and in
 * no order where no condition bounds the walk (sql/bind.ts Binder tableEntry, `reach`, pointedOf, besideArms, seekTake,
 * unboundedWalk, `#walkFilter`): over T taken in b's order, `ORDER BY b, a LIMIT $n`, `OFFSET $m` or none (bind.fixtures.ts
 * WalkFilter), a walk at `e = $1` around the points its level excludes b at, from a bound of b or none, beside another
 * filter or none, and one by the arms of an OR, is the UNION ALL of seeks, each its own ORDER BY b, a and LIMIT `$n`,
 * `$n + $m` past the OFFSET, every condition of the read its own; a DISTINCT level's split takes none, its level's
 * DISTINCT reading every row; a walk no condition bounds beside a filter its scan reads of each entry, `e <> $1`, gives
 * way to T read whole; and a walk of no filter, of a filter its partial index holds, of S's EXISTS alone, from a bound
 * of b, a page's seek, or at an equality, beside a filter, walks, one read. T's scans and requests are each case's
 * (bind.fixtures.ts walkReads), and a row of T, each of b, d, e and f 0, 1 or NULL and each placeholder 0, 1 or 2, is
 * in exactly one seek of a split where the level's condition holds it, and in none else.
 *
 * The box is exhausted: its 26 cases.
 */
export const aFilteredTakeWalksEachSeekToItsRowsAndReadsInNoOrderWhereNothingBoundsItsWalk =
	property.exhaust(
		finite((source): WalkCase => ({
			filter: source.draw(element(walkFilters)),
			offset: source.draw(element([false, true]))
		})),
		{
			needs: {},
			situations: [
				...Rec.values(walkSituation),
				"a take past an OFFSET, each seek taking the rows the OFFSET passes"
			],
			check:
				(
					_,
					c: Case<
						| (typeof walkSituation)[keyof typeof walkSituation]
						| "a take past an OFFSET, each seek taking the rows the OFFSET passes"
					>
				) =>
				(drawn) =>
					Effect.sync(() => {
						const read = walkReads[drawn.filter]
						c.note(walkSituation[drawn.filter])
						if (drawn.offset && read.takes) {
							c.note("a take past an OFFSET, each seek taking the rows the OFFSET passes")
						}
						const bound = bindSelect(walkStatement(drawn), new AdviceScope(), catalog)
						const printed = printStatement(bound.statement)
						assertThat(scansOf(bound.plan), multisetOf(read.scans), `the take's scans\n${printed}`)
						assertThat(
							requestsOf(bound.plan),
							multisetOf(read.requests),
							`the take's index requests\n${printed}`
						)
						const seeks = seeksOf(bound.statement)
						assert.equal(seeks.length, read.seeks, `the read's seeks\n${printed}`)
						const taken: SeekTake = read.takes
							? {
									orderBy: ["b", "a"],
									limit: drawn.offset
										? `$${String(walkLimitAt(drawn.filter))}::bigint + $${String(walkLimitAt(drawn.filter) + 1)}::bigint`
										: `$${String(walkLimitAt(drawn.filter))}::bigint`
								}
							: { orderBy: [], limit: undefined }
						assert.deepEqual(
							seekTakes(bound.statement),
							read.seeks === 1 ? [] : Array.from({ length: read.seeks }, () => taken),
							`what each seek takes of its own\n${printed}`
						)
						const condition = walkCondition(drawn.filter)
						if (read.seeks === 1 || condition === undefined) {
							return
						}
						for (const row of armRows) {
							for (const params of walkParams) {
								const held = Arr.filter(seeks, (seek) =>
									Arr.every(seek, (x) => armHeld(x, row, params) === true)
								).length
								assert.equal(
									held,
									armHeld(condition, row, params) === true ? 1 : 0,
									`${Formatter.format(row)} under ${Arr.join(
										Arr.map(params, (p) => (p === undefined ? "NULL" : String(p))),
										", "
									)}: in ${String(held)} seeks\n${printed}`
								)
							}
						}
					}),
			oracle: {
				kind: "specification",
				name: "each take's read as its filter shapes its walk, each row of a split in one seek"
			},
			box: "T taken in b's order with and without an OFFSET, filtered by nothing, a condition its partial index holds, one none holds, an EXISTS, a bound or a page's seek beside a filter, an equality beside one, an equality and one or two excluded points, from a bound, beside a filter, an OR, and a DISTINCT level's excluded point, every placeholder over 0, 1, 2 and NULL",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/sql/bind.ts",
					original: "\t\t\t\t\t\t\t\ttake: seekTake(folded, access.expr, stated.offset)\n",
					replacement: "\t\t\t\t\t\t\t\ttake: undefined\n",
					why: "No seek takes its own rows: the seeks state no ORDER BY and no LIMIT, each a read of every row of its part, which the level then sorts to take $n of them."
				},
				{
					file: "packages/engine/src/sql/bind.ts",
					original: '\t\t\t: binary("+", limit, offset.count)\n',
					replacement: "\t\t\t: limit\n",
					why: "Each seek takes $n rows, not the $n + $m its level reads past its OFFSET: where one seek holds the level's first $n + $m rows, the level skips $m of its $n and returns $n - $m of them or none, short of the rows the seek's later entries hold."
				},
				{
					file: "packages/engine/src/sql/bind.ts",
					original:
						"\t\t\t\ttaking === undefined ? [] : stated.flat().filter((c) => freeQualifiersOf(c).has(written))\n",
					replacement: "\t\t\t\t[]\n",
					why: "A filter of the read stays its level's, above the seeks: each seek takes its first $n rows before `d = $3` rejects some, the take short of rows that its seeks' later entries hold."
				},
				{
					file: "packages/engine/src/sql/bind.ts",
					original:
						"\t\t\tif (column === undefined || access.eq.some((b) => b.column === column)) {\n",
					replacement: "\t\t\tif (true) {\n",
					why: "No walk is split around its points: the walk at `e = $1` reads b in its filter at each entry, `b <> $2`, and passes every entry at the point before $n rows are out."
				},
				{
					file: "packages/engine/src/sql/bind.ts",
					original:
						"\t\tarms: (c: Expr) => exprFacts(c).columns.some((x) => x.table === written),\n",
					replacement: "\t\tarms: () => false,\n",
					why: "A walk's OR stays its filter: the walk at `e = $1` tests `b = $2 OR f = $3` at each entry and passes every entry the OR rejects before $n rows are out."
				},
				{
					file: "packages/engine/src/sql/bind.ts",
					original:
						"\t\t\tthis.#walkFilter(table, written, pools.flat(), stated.flat(), classes, enclosing)\n",
					replacement: "\t\t\tfalse\n",
					why: "A walk no condition bounds is kept beside its filter: T walked whole through (b, a) at `e <> $1` reads every entry the filter rejects before $n rows are out, as many as the index holds."
				},
				{
					file: "packages/engine/src/sql/bind.ts",
					original: '\t\t\t\tc.kind !== "exists" &&\n',
					replacement: "",
					why: "An existence test read as a filter of each entry the walk passes: the take of T beside S's EXISTS alone, whose every plan tests each row T's own conditions admit, gives way to T read whole, its rows sorted above it."
				},
				{
					file: "packages/engine/src/sql/bind.ts",
					original:
						"\t\tconst held = this.#planning() ? rowConjuncts(table, written, stated, classes()) : []\n",
					replacement: "\t\tconst held: ReadonlyArray<Expr> = []\n",
					why: "A condition its partial index holds is read as a filter: the walk through the partial index of `e > a`, which reaches only the rows it admits, gives way to T read whole."
				},
				{
					file: "packages/engine/src/sql/bind.ts",
					original: "\twalkBounds(table, written, access, conjuncts, enclosing).length === 0\n",
					replacement: "\ttrue\n",
					why: "A walk from a bound gives way beside its filter: the take from `b > $2` and the page from its seek read T whole and sort every row, where the walk stops once $n rows are out."
				},
				{
					file: "packages/engine/src/sql/bind.ts",
					original: "\taccess.eq.length === 0 &&\n",
					replacement: "\ttrue &&\n",
					why: "A walk at an equality gives way beside its filter: the take at `e = $1` beside `d = $2` reads every row at e and sorts them, where its walk stops once $n rows are out."
				},
				{
					file: "packages/engine/src/sql/bind.ts",
					original: '\t\t\t\tc.op !== "=" &&\n\t\t\t\tc.op !== "<>" &&\n',
					replacement: '\t\t\t\tfalse &&\n\t\t\t\tc.op !== "<>" &&\n',
					why: "A page's seek bounds no walk: the page from `(b, a) > ($2, $3)` beside `e <> $1` reads T whole and sorts every row."
				},
				{
					file: "packages/engine/src/sql/bind.ts",
					original: "\t\treturn r !== undefined && bounds(r.key, r.value)\n",
					replacement: "\t\treturn false\n",
					why: "A bound of the walk's boundary bounds no walk: the take from `b > $2` beside `e <> $1` reads T whole and sorts every row."
				}
			]
		}
	)
