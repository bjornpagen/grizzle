/**
 * The plan laws over every routine an installation installs (test/support/advice.ts): each statement grizzle sends is
 * planned under the plan advice it carries, and PostgreSQL plans exactly that plan, whatever its tables' statistics
 * hold, because nothing of the plan is PostgreSQL's choice any more (CARRY THE PLAN D1-D6).
 *
 * - **Property:** over drawn shapes (a unit of one or two fields or none, sealed where no member is mutable, so each
 *   member's seal guard stands under the laws; one to three relations, members of the unit
 *   or not, mutable inside it or not, keyed by one or two fields of their own after the unit's, with up to one key more;
 *   the second referencing the first's primary key; up to three equality lookups of a workload, each an index beside
 *   the keys, the first relation, half the time, keyed by two fields of its own with a lookup on the second; a third of
 *   the shapes two immutable members of the unit, the second's rows contained in fields of the first that hold none of
 *   its keys, a containment no foreign key states, which the rule judge reads), installed with the lookups as the
 *   engine's requests, each relation loaded with 2^14 rows and stood in a drawn pg_class state (never vacuumed; counted
 *   empty, counted as a VACUUM another session runs while its load is open counts it, every path then costing about a
 *   row, e1's tie;
 *   analyzed; skewed, analyzed over its first hundredth; large, counted at a million rows), in one transaction the case
 *   rolls back, the judge stood up: every routine of the installation (physical/install/compile.ts Installation
 *   `routines`, each query PL/pgSQL hands the planner) is planned under the advice its own SET clause holds, and
 *   - Law 1: its generated advice is the advice it carries, atom for atom, each atom matched, no node disabled;
 *   - Law 2: every column a read binds is in its scan's index condition, no join's filter equates a stored read's
 *     column with another's, and no hash or merge join pairs a stored read on its inner side with its outer side;
 *   - Law 3: no two items of its plan share an alias, no two levels a name, and each atom is matched in exactly one of
 *     its queries;
 *   - the budget: each of its queries that reads no parameter, run on the filled tables, reads within the pages its plan
 *     gives (descents times its index's height, two pages a row its index condition selects, a whole read its table's
 *     pages), never descending more than once an evaluation; and some routine's query of the run is one the budget ran
 *     (`a routine query the budget measured`), each other's unmeasured by why (advice.ts StatementBudget), so a run whose
 *     routines bind every query's parameters reads as one the budget never held.
 * - **Oracle:** PostgreSQL 19's own plans: its generated advice and its feedback on the supplied (EXPLAIN
 *   (GENERIC_PLAN, COSTS OFF, PLAN_ADVICE, VERBOSE, FORMAT JSON)), each scan's conditions, and EXPLAIN ANALYZE's buffers.
 * - **Kills:** a level's first scan atom dropped from the advice, so PostgreSQL's own choice reads it; every request of a
 *   relation landed on the first of the relation's indexes that does not serve it, a sibling, whose advised scan
 *   PostgreSQL disables; a keyed read of a second relation printed as a plain join instead of a probe; the judge's
 *   delta log read at the tuple id its walk follows hashed whole as a set join's inner instead; a sublink's query read
 *   at a level PostgreSQL names, which it flattens into a join; the advice scope minting one alias over and over, so
 *   two relations of a routine share it; and the judge of an installation that judges no table reading the sentinel no
 *   stand-up makes.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Effect, Formatter } from "effect"
import {
	type PlanShapeFeature,
	shapeCase,
	shapeGen
} from "#test/pg/physical/plan-shape.fixtures.ts"
import { baseSubstrate, Substrate } from "#test/support/substrate/substrate.ts"

/** Every routine of a drawn shape plans as the advice it carries, binds every bound column, and keeps its budget, in
 * every pg_class state. */
export const everyRoutinePlansAsItsAdviceCarriesInEveryState = property.explore(shapeGen, {
	needs: { substrate: Substrate.fresh(baseSubstrate) },
	situations: [
		"a unit's members",
		"a sealed unit's members",
		"a relation in no unit",
		"a mutable member",
		"a reference between members",
		"a containment the rule judge reads",
		"a lookup's index beside a key",
		"a relation never vacuumed",
		"a relation counted empty",
		"a relation analyzed",
		"a relation skewed",
		"a relation large",
		"a routine read through an index",
		"a routine query the budget measured"
	] satisfies ReadonlyArray<Reached<PlanShapeFeature>>,
	check:
		({ substrate }, c: Case<PlanShapeFeature>) =>
		(sketch) =>
			shapeCase(sketch, c.note).pipe(
				Effect.scoped,
				Effect.provideServiceEffect(
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				)
			),
	oracle: {
		kind: "postgresql",
		name: "PostgreSQL 19's generated advice, its feedback on the supplied, its scans' conditions and its buffers, under each routine's own advice in each pg_class state"
	},
	budget: { floor: 6, steered: 12 },
	show: Formatter.format,
	kept: [
		{
			token: ReplayToken(
				"test/pg/physical/plan-shape.test.ts#everyRoutinePlansAsItsAdviceCarriesInEveryState:-:0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0"
			),
			reason:
				"two members of a unit and no judged relation (LAWS's run at 6230b6610): the installation held no stand-up, so no session ever stood the sentinel, and its judge's one query, DELETE FROM the sentinel, could not be planned (42P01), a function no capture fires; the judge with no table judged is an empty body (physical/ddl/rules.ts `judging`)",
			since: "2026-11-27"
		},
		{
			token: ReplayToken(
				"test/pg/physical/plan-shape.test.ts#everyRoutinePlansAsItsAdviceCarriesInEveryState:-:0.0.0.0.0.0.0.1.1.0.0.0.0.0.0.0.1.0.0.1.0.1.0.0.0.0"
			),
			reason:
				"R1's rows contained in R0's f0 within the unit, a containment the rule judge reads through its law's index on R0 (doc, f0), beside a workload lookup on R0's f1 alone, whose index holds none of the columns the judge's read binds and stands before the law's in the set, the fewest keys first (physical/indexes/coverage.ts indexOrder): the judge's read of R0 lands on the law's index, the one of R0's that serves it, never that sibling (landingIn), and its walk reads each delta log row at the tuple id the row before it links, a TID scan, never the whole log hashed on ctid (sql/bind.ts tableEntry atTid). Re-derived from both kills (TC21, 2026-12-01), which no witness reached once the shapes moved: no case drew a law's index beside a later sibling, and Law 2 read only a Join Filter, never a Hash Cond",
			since: "2026-12-01"
		},
		{
			token: ReplayToken(
				"test/pg/physical/plan-shape.test.ts#everyRoutinePlansAsItsAdviceCarriesInEveryState:-:1.1.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.1"
			),
			reason:
				"a mutable member R0 referenced by R1, a containment R1's own row probe holds (physical/ddl/rules.ts addRowProbes): the probe of R1's added side asks whether each written row still stands, its query R1 first and the written rows' unnest after it, which the binder bound as a set join of the whole of R1, the key's equalities a Nested Loop's Join Filter (Law 2, rotating seeds at 6230b6610 and 346a22b6), until it moved a stored item an entry keys only from a later one to just after it (sql/bind.ts #drivenOrder, e404b237), so R1 is a probe of the unnest at its key. And the shape the e3 P1 kill needs: no other plan-shape routine binds a stored read to an earlier item's column (sql/bind.ts probeEntry) (TC21, 2026-12-01)",
			since: "2026-12-01"
		}
	],
	kills: [
		{
			file: "test/support/advice.ts",
			original: 'return { kind: "measured", label, problems }',
			replacement: 'return { kind: "unmeasured", label, why: "writes" }',
			why: "The budget runs no routine query and reports none of their problems: a shape's routines pass the budget having measured nothing, a pass no run told from one that held, where the property claims each routine query of no parameter run on filled data."
		},
		{
			file: "packages/engine/src/sql/advice.ts",
			original: "\t\t...scanned.flatMap((item) => scanAtom(item, at(item))),",
			replacement: "\t\t...scanned.slice(1).flatMap((item) => scanAtom(item, at(item))),",
			why: "A level's first scan atom dropped: PostgreSQL chooses that read's scan itself, the counted-empty tie's index among its choices, an atom grizzle does not carry (Law 1)."
		},
		{
			file: "packages/engine/src/physical/indexes/coverage.ts",
			original: "\tconst host = hostIn(hosts, covered.value, needs)\n",
			replacement:
				"\tconst host = hosts.byRelation.get(relation)?.find((c) => !serves(c.index, covered.value)) ?? hostIn(hosts, covered.value, needs)\n",
			why: "Every request of a relation lands on the first of its relation's indexes that does not serve it, a sibling of the one that does: the judge's read of R0 at (doc, f0) is advised the workload lookup's index on f1, which holds none of the columns it binds, so PostgreSQL disables the advised scan and plans the law's index, an atom grizzle does not carry (Law 1)."
		},
		{
			file: "packages/engine/src/sql/bind.ts",
			original:
				"\t\t\t[...owned.map((b) => b.conjunct), ...(ownRange?.conjuncts ?? [])].some(drives)\n",
			replacement: "\t\t\tfalse\n",
			why: "A keyed read of a second relation printed as a plain join, as before the binder (e3 P1): its binding to the earlier item's column is a join's filter, which no advice makes an index condition (Law 2)."
		},
		{
			file: "packages/engine/src/sql/bind.ts",
			original: "\t\tif (stored !== undefined && atTid !== undefined) {",
			replacement: "\t\tif (false) {",
			why: "A read of the rule judge's delta log at the tuple id its walk follows bound as a set join: grizzle advises a hash join of the whole log on `r2.ctid = r1.c1`, the stored log on its inner side, which the walk's tuple ids bind, where each step reads one row by its TID (Law 2)."
		},
		{
			file: "packages/engine/src/sql/bind.ts",
			original: "\treadsAtOwnLevel(q) ? wrapper(q, named, fence) : q\n",
			replacement: "\tq\n",
			why: "A sublink's query read at the level PostgreSQL names itself: a correlated EXISTS is flattened into a semi-join grizzle never planned (e3 P5), its advice targeting a level that no longer exists (Law 1)."
		},
		{
			file: "packages/engine/src/sql/naming.ts",
			original: "\t\tthis.#next += 1",
			replacement: "\t\tthis.#next += 0",
			why: "The advice scope mints one alias over and over: two relations of a routine share it, and each item meets both (Law 3)."
		}
	]
})
