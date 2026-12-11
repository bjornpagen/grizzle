/**
 * Every expression of grizzle's scalar language is judged as PostgreSQL judges it wherever it stands, on PostgreSQL 19:
 * a differential search over drawn expressions placed in every position a rule or a query reads one.
 *
 * Each case draws a world of closed relations over two rosters (language.ts World): Pick, Wt and Succ hold a row at
 * every key, so every closed read the language makes is proved held and has a value (C.at is total), and Next is a
 * set, empty for a flag it completes nowhere, its presence false at a pair it lacks. No term of the language is NULL,
 * so its logic is two-valued. Each case draws rows of every open relation, and an expression for each position, drawn by
 * construction over every operator family (comparisons, BETWEEN, IN, AND, OR and NOT, exact and IEEE 754
 * arithmetic, greatest and least, casts, text, sets, range endpoints, conditionals, guards and a closed relation's
 * presence, C.has) over every sort (integers, numerics, texts, closed ids, sets, booleans and both floats, NaN and
 * the infinities among them). Float arithmetic stands in a query alone, as grizzle admits it nowhere else. A query
 * compares no term with itself, which a rule refuses as true or false of every row (query/build/self-comparison.ts,
 * language.ts apartGen). The positions:
 *
 * - three row checks on Checked;
 * - a containment of a selection of Contained into the closed Allowed;
 * - a key over a selection of Keyed, each row written at every kind;
 * - three generated relations, each a generated field of a drawn type and a row check;
 * - a fold, the sum of a family's integers under a drawn selection, filled by grizzle's writer: an owner with every row
 *   nested, a stored owner a member put at a time, and a refill past a deleted member;
 * - a query's filter, an aggregate's filter, keyed and with no key, and a query's head, over Rows, whose text holds a
 *   byte bound so every filter reads it through an index (build.ts queriedRelation).
 *
 * The oracle is PostgreSQL itself: each expression, written in plain SQL from its meaning alone (closed relations as
 * values, a closed read a scalar subquery), evaluated by one SELECT at every row it is judged at. The model of
 * language.ts agrees with it at every row, and so does grizzle's host evaluator over the law model's own expressions:
 * each row check, the containment's guard, the key's selection and each generated field. Through grizzle's writer and
 * reader:
 *
 * - a row is accepted exactly where every law of its relation holds, and a refused row names exactly the laws it
 *   breaks, every check that is false at it;
 * - each stored generated value is PostgreSQL's;
 * - each owner's fold total sums the members its selection makes true;
 * - a filter returns the rows it makes true, an aggregate the groups of those rows and no row where none is, and a head
 *   delivers PostgreSQL's value, a closed read's among them (C.at is total, so a head may deliver one).
 *
 * The generator aims a steered witness at each operator family not reached in a position yet (steeredCases): the
 * position's expression is built around a node of that family over drawn operands (language.ts aimedPredGen,
 * aimedStoredGen).
 *
 * Features: every operator family in every position.
 */
import { type Reached } from "@bjornpagen/testing/features"
import { recorded, steered } from "@bjornpagen/testing/gen"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type Feature,
	nullCase,
	situations,
	steeredCases,
	recordedNullCases,
	type NullCase
} from "#test/pg/null/positions.fixtures.ts"
import { bounded } from "#test/support/deadline.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/**
 * Every expression in every position is judged as PostgreSQL judges it, in every rule and query, by the host evaluator and the writer alike.
 *
 * Its budget, measured (fastcycle's cull):
 *
 * @limitKind measured
 * @owner test/pg/null/positions.test.ts, this property's search
 * @unit cases of the rotating stream; the floor stream runs a quarter of them, rounded up
 * @scope one search of this property in one run; the steered phase's cases, its cap, run only while a required
 *   situation is pending
 * @evidence `node_modules/.bin/toolchain-test kills test/pg/null/positions.test.ts` at `{ floor: 1, steered: 48 }` after the
 *   restatement over a world that holds every key (C.at total), both kills killed, in
 *   ~/.cache/grizzle/O-NULL-tmp/nl-pos-k.log; the property's run green in nl-pos.log there (668 cases)
 * @observed 2026-12-10, 06:28 to 06:30 UTC
 * @environment metis-box, Ubuntu 26.04 on arm64 in AWS, 64 cores and 512 GiB, shared; PostgreSQL 19.0; grizzle lane
 *   O-NULL's workspace over the C.at-total change
 * @workload each declared kill applied alone and judged on the property's witnesses: its kept cases, its floor stream
 *   and its steered phase, which no run seed moves
 * @result its kill went red on its kept case
 * @decision 1, the least a generative search draws: no declared kill needs a floor or a rotating case; no headroom: a
 *   kill its witnesses stop killing fails the kill gate, which measures it again
 * @revalidate a change of its space, situations, kept cases or kills, of its label (the floor stream's seed), or of the
 *   runner's floor rule
 */
export const everyExpressionInEveryPositionIsJudgedAsPostgreSQLJudgesItInEveryRuleAndQueryByTheHostEvaluatorAndTheWriterAlike =
	property.explore(
		steered<NullCase, Feature>((steering) => recorded(steeredCases(steering), recordedNullCases)),
		{
			needs: { substrate: Substrate.fresh(baseSubstrate) },
			situations: situations satisfies ReadonlyArray<Reached<Feature>>,
			check:
				({ substrate }, c: Case<Feature>) =>
				(value) =>
					Effect.provideServiceEffect(
						nullCase(value, c),
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					).pipe(bounded),
			oracle: {
				kind: "postgresql",
				name: "each expression written in plain SQL from its meaning alone and evaluated by one SELECT at every row it is judged at, with the model of language.ts agreeing; grizzle's host evaluator, writer and reader held to its values"
			},
			budget: { floor: 1, steered: 48 },
			kept: [
				{
					token: ReplayToken(
						"test/pg/null/positions.test.ts#everyExpressionInEveryPositionIsJudgedAsPostgreSQLJudgesItInEveryRuleAndQueryByTheHostEvaluatorAndTheWriterAlike:-:1"
					),
					reason:
						"a domain that refused a closed read's value: a check or(eq(n, n), subset(Next.row(Pick.at(flag, kind)), flags)) holds of a row of kind k1, whose picked flag f1 Next completes nowhere, and a generated set Next.row(Pick.at(flag, kind)) stores the empty set, the set's domain admitting it",
					since: "2026-11-19"
				},
				{
					token: ReplayToken(
						"test/pg/null/positions.test.ts#everyExpressionInEveryPositionIsJudgedAsPostgreSQLJudgesItInEveryRuleAndQueryByTheHostEvaluatorAndTheWriterAlike:-:2"
					),
					reason:
						"a containment NOT φ OR member: a row outside Allowed whose selection eq(Pick.at(n, kind), n) is false is accepted",
					since: "2026-11-19"
				},
				{
					token: ReplayToken(
						"test/pg/null/positions.test.ts#everyExpressionInEveryPositionIsJudgedAsPostgreSQLJudgesItInEveryRuleAndQueryByTheHostEvaluatorAndTheWriterAlike:-:3"
					),
					reason:
						"a fold CHECK and the host's fill over a closed read: a member whose selection eq(Pick.at(n, kind), n) is false is filled, skipped, with its owner, into a stored owner and by a refill",
					since: "2026-11-19"
				},
				{
					token: ReplayToken(
						"test/pg/null/positions.test.ts#everyExpressionInEveryPositionIsJudgedAsPostgreSQLJudgesItInEveryRuleAndQueryByTheHostEvaluatorAndTheWriterAlike:-:4"
					),
					reason:
						"a refusal of several checks: a row whose first and second checks are false and third true is refused naming the first two",
					since: "2026-11-19"
				},
				{
					token: ReplayToken(
						"test/pg/null/positions.test.ts#everyExpressionInEveryPositionIsJudgedAsPostgreSQLJudgesItInEveryRuleAndQueryByTheHostEvaluatorAndTheWriterAlike:-:5"
					),
					reason:
						'a comparison over a concatenation decided by lengths, a prefix and a suffix: ne(concat(Pick.at(t, kind), "b"), t) is false at k1 for t "bb", of its lengths, its prefix "b" and its suffix "b", so the row check refuses the row and the containment\'s selection leaves it out',
					since: "2026-11-19"
				},
				{
					token: ReplayToken(
						"test/pg/null/positions.test.ts#everyExpressionInEveryPositionIsJudgedAsPostgreSQLJudgesItInEveryRuleAndQueryByTheHostEvaluatorAndTheWriterAlike:-:6"
					),
					reason:
						'a generated field comparing texts that read no row field: cond(eq(Pick.at(t, k1), "a"), n, m), a constant comparison in a generation expression, installs and takes its else, Pick\'s text at k1 being "b"',
					since: "2026-11-19"
				},
				{
					token: ReplayToken(
						"test/pg/null/positions.test.ts#everyExpressionInEveryPositionIsJudgedAsPostgreSQLJudgesItInEveryRuleAndQueryByTheHostEvaluatorAndTheWriterAlike:-:7"
					),
					reason:
						"a closed read with no declared bound: a generated integer narrowing mul(n, Pick.at(n, kind)) under Num.within and a generated bigint casting add(n, Pick.at(n, kind)) compile and store PostgreSQL's values",
					since: "2026-11-19"
				},
				{
					token: ReplayToken(
						"test/pg/null/positions.test.ts#everyExpressionInEveryPositionIsJudgedAsPostgreSQLJudgesItInEveryRuleAndQueryByTheHostEvaluatorAndTheWriterAlike:-:8"
					),
					reason:
						"a head neg(0.0::float8), which PostgreSQL computes as -0 and grizzle delivers as -0, a value of its own: the model read every float zero as 0 and refused a delivered -0 (trunk's pg tier at f1bf91a2f, seed 2219874524, the steered phase's case 39), kept by value since its drawn token moved with the space",
					since: "2026-11-21"
				},
				{
					token: ReplayToken(
						"test/pg/null/positions.test.ts#everyExpressionInEveryPositionIsJudgedAsPostgreSQLJudgesItInEveryRuleAndQueryByTheHostEvaluatorAndTheWriterAlike:-:9"
					),
					reason:
						"a query's filter and an aggregate's eq({}, flags), a set field's equality no B-tree entry holds (a key counts flags at 4104 bytes) and no hash class serves: the reads asked a B-tree of flags, refused UnrepresentableKey, where the equality binds nothing and filters the rows of the read whole (the rotating stream, seed 0x17c9bf2e, case 131), kept by value since its drawn token moves with the space",
					since: "2026-12-03"
				},
				{
					token: ReplayToken(
						"test/pg/null/positions.test.ts#everyExpressionInEveryPositionIsJudgedAsPostgreSQLJudgesItInEveryRuleAndQueryByTheHostEvaluatorAndTheWriterAlike:-:a"
					),
					reason:
						'a generated startsWith(cond(between(Pick.at(n, k1), 1, n), t, ""), "") installs and stores true: PostgreSQL reads the BETWEEN as 0 >= 1 AND 0 <= n, whose first side is false, so its planner folds the CASE to "" and evaluates starts_with of two constants before assigning collations, refused 42P22 at the generation expression (R3-DB\'s census at a1cb0b56, the rotating stream, seed 0x3e7637a8, case 82), kept by value since its drawn token moves with the space',
					since: "2026-12-10"
				},
				{
					token: ReplayToken(
						"test/pg/null/positions.test.ts#everyExpressionInEveryPositionIsJudgedAsPostgreSQLJudgesItInEveryRuleAndQueryByTheHostEvaluatorAndTheWriterAlike:-:b"
					),
					reason:
						"a containment the world proves: Allowed holds every pair of Kind and Flag, so the law model plans no check of Contained (a check provable at compile time compiles to no judge), where the harness demanded one, the law model installs contained (the rotating stream at 9b2b0240, seed 0x7d3fe88d, case 8, over a world of one kind and one flag), kept by value since its drawn token moves with the space",
					since: "2026-12-10"
				}
			],
			kills: [
				{
					file: "packages/engine/src/scalar/values/float.ts",
					original: "export const convertDouble = (text: string): number => Number(text)",
					replacement: "export const convertDouble = (text: string): number => Number(text) + 0",
					why: "A delivered double's -0 is read as 0, the zero a value of its own is no spelling of: the head neg(0.0::float8) PostgreSQL computes as -0 is delivered as 0, and the property fails."
				},
				{
					file: "packages/engine/src/physical/access/catalog.ts",
					original:
						'\tif (!held) {\n\t\treturn carrier === "vector"\n\t\t\t? { kind: "vector", column, types: pg, cosine }\n\t\t\t: { kind: "scalar", column, types: pg }\n\t}\n',
					replacement: "",
					why: "A set field's equality binds a B-tree of it again, as every column's did: the query and the aggregate filtering eq({}, flags) ask an index of flags no entry holds, refused UnrepresentableKey, and the property fails."
				},
				{
					file: "packages/engine/src/physical/ddl/expr.ts",
					original: "\tconst sides = composedSides(e)\n",
					replacement: "\tconst sides: ReturnType<typeof composedSides> = undefined\n",
					why: "A BETWEEN is no connective of the planned form again: one whose operand and a bound fold to a false side decides nothing on the host, so the CASE it conditions is printed, PostgreSQL's planner folds it to its ELSE arm and evaluates starts_with('', '') before assigning collations, and the generated field's installation is refused 42P22."
				},
				{
					file: "test/pg/null/positions.fixtures.ts",
					original:
						"\tw.allowed.length === w.kinds && Arr.every(w.allowed, (flags) => new Set(flags).size === w.flags)",
					replacement: "\tfalse",
					why: "The harness demands a check of a containment the world proves again: the law model plans none, as a check provable at compile time compiles to no judge, and the kept world whose Allowed holds every pair fails the law model installs contained."
				}
			]
		}
	)
