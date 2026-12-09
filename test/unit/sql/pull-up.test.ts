/**
 * Print pulled up (sql/pull-up.ts): a statement's text states a sub-query of a FROM list only where PostgreSQL plans it
 * as one. A simple sub-query, one core of no WITH, ORDER BY, LIMIT, OFFSET, DISTINCT, GROUP BY or HAVING whose targets
 * call no aggregate, window or set-returning function and no VOLATILE one, which PostgreSQL pulls up into its reader
 * before it plans, is printed flattened into its reader: its FROM items in its place, its WHERE conjoined before the
 * reader's, and every reference to its columns, the reader's ORDER BY's among them, its target. Every other sub-query
 * stays one, and a statement holding a simple one is refused as an internal compiler error.
 *
 * Box: every reader of one or two FROM items, each a table, a simple sub-query (plain, filtered, of a computed target,
 * reading a simple sub-query in turn, or reading one only a second round flattens) or a sub-query kept for one reason
 * each (an aggregate, a set-returning or a VOLATILE target, an ORDER BY, DISTINCT, a GROUP BY, LATERAL, a placeholder
 * no reference reads, a correlated target an aggregate reads, the reader then LATERAL beside the outer relation it
 * reads), with and without a WHERE reading the first item's first column again, an ORDER BY of the first item's two
 * columns, reading its first again as the WHERE does, and a reference reading a column name unqualified, which the
 * printer refuses: a column named unqualified in a query reads a name nothing binds
 * there, held at the statement as the lowering built it (sql/scope.ts assertScoped, 962f3a9fd4), which superseded the
 * pin that kept a sub-query whose column such a reference named.
 *
 * Oracle: the statement built a second way, each simple sub-query flattened into its reader by hand, printed; the
 * invariant read off the shape; and the printer's scope refusal of every reader reading a column unqualified.
 *
 * Features: a sub-query flattened, a chain of them, one in a second round, a WHERE conjoined, a computed target
 * substituted, an ORDER BY read through, and each reason a sub-query stays one, a computed target read twice among them.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { boolean, element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import type { Expr, FromSource, Select, SelectCore } from "#compiler/sql/ast.ts"
import {
	col,
	core,
	cteRef,
	cteRefAs,
	derived,
	distinctCore,
	operandSelect,
	select,
	table,
	targetAs
} from "#compiler/sql/build.ts"
import { printedOnce } from "#compiler/sql/print-once.ts"
import { printStatement } from "#compiler/sql/print.ts"
import { assertPulledUp, pulledUpStatement } from "#compiler/sql/pull-up.ts"
import { identityHooks, transformStatement } from "#compiler/sql/transform.ts"
import {
	flattenedByHand,
	holdsFlattenable,
	type PullUpFeature,
	pullUpFeatures,
	type ReaderShape,
	readerFeaturesOf,
	readerGen,
	readerStatementOf,
	refusesUnqualified,
	statedOf,
	type TwiceShape,
	twiceShapes,
	twiceStatementOf
} from "#test/unit/sql/pull-up.fixtures.ts"

/** Exactly the sub-queries PostgreSQL pulls up are printed flattened, and a statement holding one is refused. */
export const everySimpleSubQueryOfAFromListIsPrintedFlattenedIntoItsReaderExactlyWherePostgreSQLPullsItUp =
	property.exhaust(finite(readerGen), {
		needs: {},
		situations: pullUpFeatures,
		check: (_, k: Case<PullUpFeature>) => (shape: ReaderShape) =>
			Effect.sync(() => {
				for (const feature of readerFeaturesOf(shape)) {
					k.note(feature)
				}
				const statement = readerStatementOf(shape)
				if (shape.unqualified) {
					assert.throws(
						() => printedOnce(statement),
						refusesUnqualified,
						`${Formatter.format(shape)}: a reader naming a column unqualified, refused for its scope`
					)
					return
				}
				assert.equal(
					printStatement(pulledUpStatement(statement)),
					printStatement(flattenedByHand(shape)),
					`${Formatter.format(shape)}: each simple sub-query flattened into its reader, every other kept`
				)
				let refused = false
				try {
					assertPulledUp(statement)
				} catch {
					refused = true
				}
				assert.equal(
					refused,
					holdsFlattenable(shape),
					`${Formatter.format(shape)}: refused exactly where it holds a sub-query PostgreSQL pulls up`
				)
				assertPulledUp(printedOnce(statement))
			}),
		oracle: {
			kind: "second-implementation",
			name: "the shape's statement built with each simple sub-query flattened into its reader by hand, the invariant read off the shape, and the scope refusal of an unqualified reference"
		},
		box: "a reader of one or two FROM items of every kind, with and without a WHERE, an ORDER BY and an unqualified reference",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/pull-up.ts",
				original:
					"\t\titem.lateral !== false || pinned.aliases.has(item.alias) ? undefined : simpleColumns(item.query)\n",
				replacement: "\t\tpinned.aliases.has(item.alias) ? undefined : simpleColumns(item.query)\n",
				why: "A LATERAL sub-query flattened: its references to the items before it, which PostgreSQL pulls up only under conditions of its own, moved into a FROM list that no longer says LATERAL."
			},
			{
				file: "packages/engine/src/sql/pull-up.ts",
				original: "\t\tsimple &&= overRowsOf(x) === undefined && !returnsSet(x)\n",
				replacement: "\t\tsimple &&= !returnsSet(x)\n",
				why: "A sub-query of an aggregate target flattened: its one row of aggregates becomes the reader's aggregate over every row the reader joins."
			},
			{
				file: "packages/engine/src/sql/pull-up.ts",
				original: "\t\tsimple &&= overRowsOf(x) === undefined && !returnsSet(x)\n",
				replacement: "\t\tsimple &&= overRowsOf(x) === undefined\n",
				why: "A sub-query of a set-returning target flattened: its rows multiplied by the reader's other items, the set-returning call moved into the reader's targets."
			},
			{
				file: "packages/engine/src/sql/pull-up.ts",
				original: "\tif (holdsVolatile(e)) {\n\t\treturn false\n\t}\n",
				replacement: "",
				why: "A sub-query of a VOLATILE target flattened: the call evaluated once per reference to its column, never once per row of the sub-query."
			},
			{
				file: "packages/engine/src/sql/pull-up.ts",
				original: "\t\tq.orderBy.length === 0 &&\n",
				replacement: "",
				why: "A sub-query of its own ORDER BY flattened: the order it states, which PostgreSQL keeps by planning it as one, lost."
			},
			{
				file: "packages/engine/src/sql/pull-up.ts",
				original: "\t\tbody.distinct === false &&\n",
				replacement: "",
				why: "A DISTINCT sub-query flattened: its duplicates kept in the reader."
			},
			{
				file: "packages/engine/src/sql/pull-up.ts",
				original: "\t\tbody.groupBy.length === 0 &&\n",
				replacement: "",
				why: "A grouped sub-query flattened: one row per group becomes one row per row grouped."
			},
			{
				file: "packages/engine/src/sql/pull-up.ts",
				original: "\t\t\t\torderBy: query.orderBy.map((o) => ({ ...o, expr: through(o.expr) })),\n",
				replacement: "\t\t\t\torderBy: query.orderBy,\n",
				why: "A reader's ORDER BY left reading a flattened sub-query's column, whose alias is gone."
			},
			{
				file: "packages/engine/src/sql/pull-up.ts",
				original: "\t\t\twheres.push(conjunct)\n",
				replacement: "",
				why: "A flattened sub-query's WHERE dropped: the reader reads every row its table holds."
			},
			{
				file: "packages/engine/src/sql/pull-up.ts",
				original: "\treturn holdsPlaceholder(e) || holdsSubquery(e) ? n === 1 : n <= 1\n",
				replacement: "\treturn holdsSubquery(e) ? n === 1 : n <= 1\n",
				why: "A sub-query whose placeholder no reference reads flattened: the placeholder gone from its unit's text, the unit's block of placeholders broken and PostgreSQL left a parameter of no type."
			},
			{
				file: "packages/engine/src/sql/pull-up.ts",
				original: "\treturn holdsPlaceholder(e) || holdsSubquery(e) ? n === 1 : n <= 1\n",
				replacement: "\treturn holdsPlaceholder(e) || holdsSubquery(e) ? n === 1 : true\n",
				why: "A computed target read twice substituted at both references: the expression printed twice where its level printed it once."
			},
			{
				file: "packages/engine/src/sql/pull-up.ts",
				original: "\t\tflat !== undefined;\n\t\tflat = flattened(current, pinned)\n",
				replacement: "\t\tflat !== undefined;\n\t\tflat = undefined\n",
				why: "One round only: a sub-query a flattened one brought into its reader, read once there, left a level PostgreSQL pulls up, which the invariant refuses."
			},
			{
				file: "packages/engine/src/sql/pull-up.ts",
				original: "\t\t\t(aggregated?.has(column) !== true || anchored(e, own))\n",
				replacement: "\t\t\ttrue\n",
				why: "A correlated target an aggregate of the reader reads flattened into its argument: the aggregate, reading outer columns alone, becomes the outer query's, which a FROM item of its own level cannot hold (42803, rule-aggregate's keyed LATERAL aggregate at train C's tip)."
			},
			{
				file: "packages/engine/src/sql/pull-up.ts",
				original:
					"\t\t\tcore: namesKept(\n\t\t\t\tasSet(\n\t\t\t\t\tsubstitution.coreChildren({ ...core, from, where, among: [...amongs, ...core.among] })\n\t\t\t\t),\n\t\t\t\tcore\n\t\t\t),\n",
				replacement:
					"\t\t\tcore: asSet(\n\t\t\t\tsubstitution.coreChildren({ ...core, from, where, among: [...amongs, ...core.among] })\n\t\t\t),\n",
				why: "A kept sub-query's bare target rewritten by the flatten of the one it reads renamed: its column, named by the bare column, takes the substituted column's name, and its reader's reference names a column the query no longer delivers (42703, rule-aggregate's lateral key read at train C's tip)."
			},
			{
				file: "packages/engine/src/sql/pull-up.ts",
				original: "\tfor (const clause of clauses) {\n\t\tcounting.expr(clause)\n\t}\n",
				replacement: "",
				why: "A target its query's ORDER BY reads again counted by the core's references alone, read once, so substituted at both: a computed target printed twice where its level printed it once, and a placeholder twice in its unit's text (a placeholder target an ordered reader's core and its ORDER BY read, which test/pg/sql/fold found against a twin no pull-up reads through)."
			},
			{
				file: "packages/engine/src/sql/pull-up.ts",
				original: "\t\t\tclauses: clauses.map((clause) => substitution.expr(clause))\n",
				replacement: "\t\t\tclauses\n",
				why: "A query's clauses counted in a second round as they read before the first: their references to a sub-query the first round flattened in, which now read its FROM items, are not counted, so a computed target of a second round's sub-query the ORDER BY reads again is substituted at both."
			},
			{
				file: "packages/engine/src/sql/print-once.ts",
				original:
					"\tconst printed = pulledUpStatement(isDmlWithWith(nested) ? dmlPrintedOnce(nested) : nested)\n",
				replacement: "\tconst printed = isDmlWithWith(nested) ? dmlPrintedOnce(nested) : nested\n",
				why: "No sub-query printed flattened: every simple level left to PostgreSQL's pull-up, which the invariant refuses."
			}
		]
	})

/**
 * How two references of one NOT MATERIALIZED CTE stand in a reader's FROM list, each in a simple sub-query of its own:
 * each under an alias of its own (a snapshot's recorded statement, pantry's replay at 17031b2d's generate), or both
 * under the CTE's own name (a stored relation's CREATE TABLE … AS, the ledger's result composition at 3b3a6778).
 */
type CopiesShape = "aliased references" | "references by the CTE's name"

/**
 * The statement of `shape`: `WITH "c" AS NOT MATERIALIZED (SELECT "x"."a" FROM "s"."t" AS "x")` read by two simple
 * sub-queries of the reader's FROM list, `"p"` and `"q"`, each reading `"c"` alone, the reader joining their columns.
 */
const copiesStatementOf = (shape: CopiesShape): Select => {
	const reference = (as: string): FromSource =>
		shape === "aliased references" ? cteRefAs("c", as) : cteRef("c")
	const readerOf = (as: string, alias: string): FromSource => {
		const via = shape === "aliased references" ? as : "c"
		return derived(
			operandSelect(core([targetAs(col(via, "a"), "a")], [reference(as)], undefined)),
			alias,
			false
		)
	}
	return {
		...select(
			distinctCore(
				[targetAs(col("p", "a"), "pa"), targetAs(col("q", "a"), "qa")],
				[readerOf("c1", "p"), readerOf("c2", "q")],
				undefined
			)
		),
		with: {
			recursive: false,
			ctes: [
				{
					name: "c",
					materialized: "NOT MATERIALIZED",
					query: operandSelect(
						core([targetAs(col("x", "a"), "a")], [table("s", "t", "x")], undefined)
					)
				}
			]
		}
	}
}

/** How the copies stand: whether each reference is aliased apart, else read by the CTE's own name. */
const copiesGen: Gen<CopiesShape> = (source) =>
	source.draw(boolean) ? "aliased references" : "references by the CTE's name"

/** Each FROM list of `statement`'s queries, at any depth, by the names its items declare, as often as each declares it. */
const fromNames = (statement: Select): ReadonlyArray<ReadonlyArray<string>> => {
	const lists: Array<ReadonlyArray<string>> = []
	transformStatement(statement, {
		...identityHooks,
		core: (c: SelectCore) => {
			lists.push(
				Arr.flatMap(c.from, (item) =>
					item.kind === "joins"
						? Arr.flatMap([item.first, ...Arr.map(item.steps, (step) => step.source)], (s) =>
								s.alias !== undefined ? [s.alias] : s.kind === "cte" ? [s.name] : []
							)
						: item.alias !== undefined
							? [item.alias]
							: item.kind === "cte"
								? [item.name]
								: []
				)
			)
			return c
		}
	})
	return lists
}

/** No flatten prints one name twice in one FROM list, two copies of a CTE's query printed in place among them. */
export const noFlattenPrintsOneNameTwiceInOneFromListTwoCopiesOfACtesQueryAmongThem =
	property.exhaust(finite(copiesGen), {
		needs: {},
		situations: ["aliased references", "references by the CTE's name"] satisfies ReadonlyArray<
			Reached<CopiesShape>
		>,
		check: (_, k: Case<CopiesShape>) => (shape: CopiesShape) =>
			Effect.sync(() => {
				k.note(shape)
				const printed = printedOnce(copiesStatementOf(shape))
				const at = printStatement(printed)
				assert.ok(printed.kind === "select", `${shape}: a query printed once is a query`)
				for (const names of fromNames(printed)) {
					assert.deepEqual(
						Arr.filter(names, (n, i) => names.indexOf(n) !== i),
						[],
						`${shape}: a FROM list declares each name once (42712), ${at}`
					)
				}
				assertPulledUp(printed)
			}),
		oracle: {
			kind: "specification",
			name: "PostgreSQL's rule that a FROM list declares each name once (parse_relation.c checkNameSpaceConflicts, 42712), over the statement print once prints"
		},
		box: "a NOT MATERIALIZED CTE read by two simple sub-queries of one FROM list, its references aliased apart or by its name",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/pull-up.ts",
				original:
					"\tif ([...own].some((name) => (declared.get(name) ?? 0) - (name === item.alias ? 1 : 0) > 0)) {\n",
				replacement: "\tif (false) {\n",
				why: "A flatten brings a sub-query's names into a FROM list another item already declares them in: the second copy of the CTE's query flattened beside the first prints its alias twice in the reader's FROM list, the 42712 that refused pantry's migrate and the ledger's stored relation."
			}
		]
	})

/** The conjuncts of a level's WHERE, an AND's each; none where it has none. */
const conjunctsOf = (where: Expr | undefined): ReadonlyArray<Expr> =>
	where === undefined ? [] : where.kind === "and" ? where.args : [where]

/**
 * A level's memberships and its WHERE's conjuncts are sets (sql/ast.ts CoreFrame; sql/identity.ts withAmong;
 * sql/build.ts distinctConjuncts): one membership two builders state, its rows read under an alias of each's own, or a
 * membership or an equality a flatten brings into a reader that states it, it states once; a conjunct holding a
 * sub-link or a VOLATILE call it states each time.
 */
export const aLevelStatesOnceAMembershipOrAnEqualityTwoPathsStateButASubLinkOrAVolatileCallEachTime =
	property.exhaust(
		finite((source) => source.draw(element(twiceShapes))),
		{
			needs: {},
			situations: twiceShapes,
			check: (_, k: Case<TwiceShape>) => (shape: TwiceShape) =>
				Effect.sync(() => {
					k.note(shape)
					const statement = twiceStatementOf(shape)
					const pulled = pulledUpStatement(statement)
					const at = printStatement(pulled)
					const level =
						pulled.kind === "select" && pulled.body.kind === "core" ? pulled.body : undefined
					assert.ok(level !== undefined, `${shape}: the statement pulls up into one level, ${at}`)
					assert.deepEqual(
						Arr.map(level.from, (item) => (item.kind === "joins" ? item.first.kind : item.kind)),
						["table"],
						`${shape}: the sub-query flattened into its reader, ${at}`
					)
					assert.deepEqual(
						{ memberships: level.among.length, conjuncts: conjunctsOf(level.where).length },
						statedOf(shape),
						`${shape}: each membership and each condition stated once, a sub-link or a VOLATILE call each time, ${at}`
					)
					assertPulledUp(printedOnce(statement))
				}),
			oracle: {
				kind: "specification",
				name: "a level's memberships and conjuncts are sets, by the membership's identity (its columns and its rows, each alias they declare at its place) and the conjunct's text, but for a conjunct holding a sub-link or a VOLATILE call, kept each time"
			},
			box: "one membership two builders state of a level under two aliases of its rows, and a membership, an equality, a correlated EXISTS and a comparison with a VOLATILE call a flatten brings into a reader that states it of the same column",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/sql/identity.ts",
					original:
						"\tamong.length === 0 ? c : { ...c, among: distinctAmong([...c.among, ...among]) }\n",
					replacement: "\tamong.length === 0 ? c : { ...c, among: [...c.among, ...among] }\n",
					why: "A level's memberships a list: the second builder's statement of one membership stands beside the first, which a membership of several columns binds as a second identical DISTINCT driving item CROSS JOINed with the first, and the property fails."
				},
				{
					file: "packages/engine/src/sql/identity.ts",
					original: "\t\tif (seen.has(identity)) {\n\t\t\treturn false\n\t\t}\n",
					replacement: "",
					why: "No membership merges into one a level holds: both builders' statements and the flattened sub-query's beside its reader's stand, and the property fails."
				},
				{
					file: "packages/engine/src/sql/identity.ts",
					original: "\t\t\t\treturn alias === undefined ? source : { ...source, alias }\n",
					replacement: "\t\t\t\treturn source\n",
					why: "A membership's identity reads its rows' aliases as they are written: each statement of one, its rows read under an alias of its own, is a membership apart, and the property fails."
				},
				{
					file: "packages/engine/src/sql/pull-up.ts",
					original:
						"\t\t\t\tasSet(\n\t\t\t\t\tsubstitution.coreChildren({ ...core, from, where, among: [...amongs, ...core.among] })\n\t\t\t\t),\n",
					replacement:
						"\t\t\t\tsubstitution.coreChildren({ ...core, from, where, among: [...amongs, ...core.among] }),\n",
					why: "A flatten conjoins a sub-query's WHERE and memberships with its reader's as lists: the membership and the equality both state, read through the substitution, stand twice in the level it makes, and the property fails."
				},
				{
					file: "packages/engine/src/sql/build.ts",
					original: "\t\tif (seen.has(text)) {\n\t\t\treturn false\n\t\t}\n",
					replacement: "",
					why: "No conjunct merges into one a level holds: the equality the sub-query and its reader both state stands twice in the flattened level, and the property fails."
				},
				{
					file: "packages/engine/src/sql/pull-up.ts",
					original:
						"\topacities.getOrInsertComputed(e, (x) => holdsSubquery(x) || holdsVolatile(x))\n",
					replacement: "\topacities.getOrInsertComputed(e, (x) => holdsVolatile(x))\n",
					why: "A conjunct holding a sub-link merges into one of its text: the correlated EXISTS the sub-query and its reader both state is printed once, which print once counts the CTEs it reads by, and the property fails."
				},
				{
					file: "packages/engine/src/sql/pull-up.ts",
					original:
						"\topacities.getOrInsertComputed(e, (x) => holdsSubquery(x) || holdsVolatile(x))\n",
					replacement: "\topacities.getOrInsertComputed(e, (x) => holdsSubquery(x))\n",
					why: "A conjunct holding a VOLATILE call merges into one of its text: the comparison with random() the sub-query and its reader both state, two draws of it, is one draw, which keeps rows the two would not, and the property fails."
				}
			]
		}
	)
