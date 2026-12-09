/**
 * Index serving judged by the plan laws, over generated schemas and workloads and over drawn index requests, at volume,
 * in every pg_class state.
 *
 * The index engine (physical/indexes/engine.ts) claims, for every request it plans, an index that serves it, and it
 * creates an index only for a request nothing installed serves. grizzle carries each read's proven plan to PostgreSQL as
 * plan advice, so PostgreSQL judges the index each request resolves to, not a plan of its choosing (serving.ts): every
 * request's probe, held to its index by the advice that index's plan prints, plans as advised (Law 1), binds every
 * column it conditions by its index condition (Law 2), and reads within its descent and its rows' pages, with no sort
 * when it asks an order (the budget); and every created index is needed, some request it serves going unserved once it
 * is dropped. The serving rule is never restated here.
 *
 * Two populations, each installed by the fresh-install compiler, loaded at volume (serving.ts volumeRows), but for the
 * product reads below, and stood in each pg_class state in a transaction rolled back after it (never vacuumed, counted
 * empty, analyzed, skewed, large):
 *
 * - Generated workloads. A program of the public-boundary generator (test/support/oracle/public) is a schema and its
 *   reads; its reads are the workload of its full world's login, installed as `grizzle generate` drafts it, every read
 *   as a served Db of the world reads it and every routine of the installation held to the plan laws, each of no
 *   parameter to its budget, and every request its bound plans and its laws asked held served. Every field of a
 *   relation's keys holds the series itself, so keys stay distinct, and every other field the series spread over
 *   spreadValues values (serving.ts), so one field alone selects about 140 rows and two select about one: a scan of an
 *   index whose lead the probe leaves unbound is told from one that serves it. A read whose own rows multiply its
 *   relations' (two keyed relations no condition joins, both read) is held to the laws over a load of fewer rows, as
 *   many as keep its rows within volume's (serving.fixtures.ts readPopulation), since at volume such a read delivers
 *   millions of rows or hundreds of millions, which no plan escapes (an EXPLAIN ANALYZE of one ran 70 s,
 *   SERVING-HANG-DCBRT); the routines and the requests are judged at volume. A workload whose access path PostgreSQL
 *   could not index (an unbounded text or numeric key) is refused as UnrepresentableKey, a named outcome. Its kept
 *   cases, each a failure report the index engine's fix closed (physical/indexes/engine.ts), are recorded beside the
 *   space (workloadRegressions) and replayed by their tokens with the draws their cases resolved them by, each reason
 *   the finding as the judge of its day read it.
 * - Drawn requests. A fixed schema holds a plain table, a range key's GiST index (Booking, on room and during), two range
 *   keys' GiST indexes led by a column of few values, a boolean (Shift, on standby, worker and during, standby true on
 *   one row in ten) and a closed id of a drawn roster of four to eight handles (Rota, on shade, worker and during, shade
 *   its first handle on nine rows in ten), a selected side's unique (at most one remainder deposit per line) beside a
 *   foreign key on its column, and the engine is handed drawn requests on it: workload B-tree requests of every use, law
 *   probes, and GiST range predicates on during with any of Booking's scalars. Its kept cases plant the requests an
 *   engine is tempted to serve wrongly: an equality pair beside a range over the same two columns in the other order,
 *   which one index serves; and, on Shift and on Rota of five and of eight shades, whose GiST indexes place their
 *   entries by worker, their first column of many values, ranges, lookups and law probes on worker or on the column of
 *   few values alone, which a B-tree serves.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Effect, Formatter } from "effect"
import {
	requestCase,
	type RequestFeature,
	requestSketchGen,
	workloadCase,
	type WorkloadFeature,
	workloadSpace
} from "#test/pg/physical/serving.fixtures.ts"
import type { ServingFeature } from "#test/pg/physical/serving.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/**
 * What a generated workload must reach: its installation, an equality probe served, and a membership beside an Allen
 * read, which the space aims a witness at (serving.fixtures.ts workloadSpace).
 */
const workloadSituations = [
	"a workload installed",
	"equality probe served",
	"a membership beside an Allen read"
] as const satisfies ReadonlyArray<Reached<ServingFeature | WorkloadFeature>>

/**
 * Every served read and routine of a generated workload holds the plan laws, every request it plans is served, and
 * every index it creates is needed, in every pg_class state, each case installing its workload on its own substrate
 * (Substrate.fresh). And every served read, a parameterized one as much as one of no parameter, holds the page law
 * (page-law.ts), run at values drawn from the stored rows it compares and at the values its program drew: each scan of
 * its plan reads at most 2 × (S × h + R) pages where the read keys its occurrence, S the searches a keyed path makes (one
 * an evaluation of its own conditions, one a row of the other input of a join whose conditions read it), h the tallest
 * index of its relation, R the rows it matches; the 2 is one leaf page and one heap page a matched row, and the descent's
 * h pages with the one leaf a search ends on past its rows within 2h, h ≥ 1. Where the read keys it by nothing, or no
 * index stands on its relation, at most the smallest structure that holds its columns an evaluation: the heap's pages,
 * since no state holds an all-visible page and a covering index read index-only also reads every heap page.
 *
 * Its pre-conversion budget: runs 10, coverage cases 10 (test/pg/physical/serving.test.ts at fa10bca50).
 */
export const everyRequestAGeneratedWorkloadPlansIsServedAndEveryIndexItCreatesIsNeeded =
	property.explore(workloadSpace, {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: workloadSituations,
		check:
			({ substrate }, c: Case<ServingFeature | WorkloadFeature>) =>
			(workload) =>
				Effect.provideServiceEffect(
					Effect.scoped(workloadCase(workload, c.note)),
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				),
		oracle: {
			kind: "postgresql",
			name: "PostgreSQL 19's plans under the carried advice in every pg_class state: each served read's and routine's, and each planned request's probe through the index it resolves to, its generated advice, feedback, index conditions and buffers; every created index needed"
		},
		budget: { floor: 3, steered: workloadSituations.length },
		show: Formatter.format,
		kept: [
			{
				token: ReplayToken(
					"test/pg/physical/serving.test.ts#everyRequestAGeneratedWorkloadPlansIsServedAndEveryIndexItCreatesIsNeeded:-:0.3.1.0.0.1.0.0.1.0.1.0.1.0.0.1.0.0.1.0.1.0.1.0.1.0.1.0.1.0.1.2.1.0.1.0.1.0.1.0.0.1.0.0.1.2.1.2.0.1.0.1.0.1.0.1.2.1.2.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.b8k.0.0.0.2.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.1.11xc.guu.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.0.0.0.1.0.0"
				),
				reason:
					"Rel0x0 keyed by a numeric(5,2) field, filled past 99,999 rows in a filled state, where the load's key, its series over 100, passed 999.99 and the fill failed 22003 before any plan was read (rotating seed 0xaf91f91d at NOSETTINGS): each fixed value is now drawn within the column's precision (serving.fixtures.ts fixedValues)",
				since: "2026-11-26"
			},
			{
				token: ReplayToken(
					"test/pg/physical/serving.test.ts#everyRequestAGeneratedWorkloadPlansIsServedAndEveryIndexItCreatesIsNeeded:-:1.0.0.0.0.0.0.2.0.0.2.2.2.1.0.0.1.1.0.0.0.0.0.0.0.3.0.2.2.2.2.2.0.0.1.0.1.0.0.0.0.1.0.0.2.0.0.0.0.0.0.1.0.0.1.0.1.2.1.1.0.0.0.0.0.0.1.0.1.1.0.0.2.2.2.2.2.0.0.3.2.3.2.0.0.0.0.1.0.0"
				),
				reason:
					"an equality lookup on A's boolean key column, which answers half its rows through the primary key, beside a range predicate on Task binding its closed id but not the numeric of many values after it in the GiST index another range predicate creates",
				since: "2026-10-29"
			},
			{
				token: ReplayToken(
					"test/pg/physical/serving.test.ts#everyRequestAGeneratedWorkloadPlansIsServedAndEveryIndexItCreatesIsNeeded:-:2.0.0.0.2.2.1.1.1.1.0.1.2.2.2.1.1.0.1.1.1.0.0.2.2.2.1.0.0.1.1.0.2.1.1.0.3.0.0.0.2.0.2.0.2.1.1.0.1.1.1.0.2.1.2.0.2.0.2.2.3.3.2.0.1.0.1.0.1.1.0.0.1.2.1.3.2.1.1.0.1.1.0.2.0.0.1.1.3.1.0.1.1.1"
				),
				reason:
					"a range on Overlaps' JsonbPretty, a closed handle, by equality and its fixed0, a numeric of many values, by a range, beside range predicates whose GiST index holds both: GiST places its entries by fixed0, so its scan would read the range across every handle, and the range is planned on a B-tree of its own. Planned generically at the load's 20,000 rows, the B-tree (5.41) ties the GiST index (5.40): each is priced at one page of the 50 rows the default range selectivity estimates, and gistcostestimate charges its descent ceil(ln N) comparisons against btcostestimate's ceil(log2 N), 0.0125 less, so PostgreSQL takes the GiST index, which read 75 of its 149 pages, its whole size the most such a read touches. Filled at its derived 51,613 rows, past one page of the GiST index (129.0 rows a page at the load), PostgreSQL takes the B-tree (measured 2026-11-23)",
				since: "2026-11-10"
			},
			{
				token: ReplayToken(
					"test/pg/physical/serving.test.ts#everyRequestAGeneratedWorkloadPlansIsServedAndEveryIndexItCreatesIsNeeded:-:3.1.0.1.0.1.0.0.0.3.3.1.0.1.3.1.1.2.0.0.1.2.1.1.1.3.3.0.3.2.1.3.3.3.1.2.1.1"
				),
				reason:
					"a range on DateSubtract's (fixed0, tick0, B1), planned on a B-tree led by fixed0, beside range predicates whose GiST index leads with Bool for one on (LineVertical, Bool) and holds fixed0 and tick0 but not B1: PostgreSQL sweeps that GiST index for the range, which no order of it serves beside the requests its order answers to, though it lacks one of the range's fields (serving.ts keyOrdersConflict). And its read excludes a point of the range, `B1 <> $7` beside `B1 >= $8`: one scan read B1 in its index condition and again in its filter (Law 2, v1@r4.b_1, every pg_class state), each entry at the point read and discarded; the read is its two seeks, `B1 >= $8 AND B1 < $7` and `B1 >= $8 AND B1 > $7`, each its index range alone (sql/bind.ts excludedPoint)",
				since: "2026-11-14"
			},
			{
				token: ReplayToken(
					"test/pg/physical/serving.test.ts#everyRequestAGeneratedWorkloadPlansIsServedAndEveryIndexItCreatesIsNeeded:-:4.1.0.1.1.0.1.0.0.1.1.0.1.1.0.1.0.0.0.1.1.1.0.1.1.1.1.1.0.1.0.1.1.1.1.1.0.0.1.1.1.0.1.0.0.0.1.2.0.1.0.1.1.1.1.0.1.1.1.0.1.2.1.1.1.1.1.0.1.1.1.1.0.0.1.1.1.0.0.0.1.0.0.1.0.1.1.1.0.0.1.1.0.0.0.1.1.0.1.0.1.1.0.1.0.1.1.0.0.0.0.0.1.1.1.1.1.1.0.0.1.1.0.0.0.0.0.0.1.0.0.1.0.1.1.0.0.0.1.0.1.0.1.1.0.0.0.0"
				),
				reason:
					"lookups and a join key on DistPs's (fixed0, tick0), (Nameicregexeq, tick0) and four of its fields beside range predicates on five of its fields, on (Nameicregexeq, tick0, Bool), on (tick0, Bool) and on Bool alone: the widest predicate's GiST index answers every one of the predicates, each column that may lead it kept until the one on Bool narrows them (physical/indexes/engine.ts leadDraft), so it leads with Bool, and PostgreSQL sweeps it for the lookups, which no order of it serves beside them",
				since: "2026-11-14"
			},
			{
				token: ReplayToken(
					"test/pg/physical/serving.test.ts#everyRequestAGeneratedWorkloadPlansIsServedAndEveryIndexItCreatesIsNeeded:-:5.0.0.1.0.0.1.0.0.0.0.1.1.0.1.1.0.0.0.1.1.0.1.0.0.0.0.1.0.0.2.1.1.0.1.0.0.0.0.1.0.0.0.0.0.0.1.0.1.0.1.1.0.0.0.0.0.0.0.0.1.0.1.0.0.0.1.1.0.0.1.1.0.0.0.1.1.0.0.0.1.1.0.1.0.0.1.0.1.0.0.0.0.1.0.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.1.0.0.0.0.0.0.1.1.0.1.0.0.0.0.0.1.0.1.0.0.1.0.0.0.0.0.0.2.2.0.0.1.1.0.0.1.1.1.0.0.0.1.1.2.1.1.1.0.1.1"
				),
				reason:
					"an equality lookup on SpgTextLeafConsistent's Name, planned on its primary key, beside a range predicate on (Name, tick0, Bool) whose GiST index leads with tick0 for a range predicate on (tick0, Bool) that another GiST index serves, one its order answers to (PlannedIndex answers): PostgreSQL sweeps it for the lookup, which no order of it serves beside them. And an attachment reads three of its occurrences, two at the parent's Bool: the second's bool, equated with the first's, which the enclosing level's value fixes, was the Join Filter of the two probes, the first's bound bool read again (Law 2, v2@r25.bool, every pg_class state); a column its level fixes is that value in the level's other equalities (sql/bind.ts Binder `#fixedLevel`), so the second probe reads its bool at the value",
				since: "2026-11-14"
			},
			{
				token: ReplayToken(
					"test/pg/physical/serving.test.ts#everyRequestAGeneratedWorkloadPlansIsServedAndEveryIndexItCreatesIsNeeded:-:0.4.1.0.1.0.1.0.1.0.0.1.0.1.0.1.2.0.0.1.0.1.0.1.0.0.0.1.2.0.1.0.1.0.0.1.0.0.1.0.1.0.1.0.1.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.2.0.0.0.0.0.pa8.0.0.3.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.1.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.4.0.0.0.0.0.0.1.0"
				),
				reason:
					"a key lookup on Rel0x0's key (Bool, field0) beside a page seek on (field0, Bool), field0 bound and Bool ordered, which needs an index leading with the key's columns in the other order, where the key's index serves the lookup and an equality lookup on Bool: empty as installed, PostgreSQL breaks the tie of the two indexes by the latest, the seek's, and reads the key's one row through it, which the judge held to the key's own index until it read the plan for the run its index condition binds (serving.ts, empty as installed). And its read's second rule states `Bool = 1 AND Bool = 0` beside a NOT EXISTS of Rel0x0: PostgreSQL proves that arm empty (a class of two unequal constants) and plans no read of it, where the binding carried INDEX_ONLY_SCAN and NO_GATHER of its two scans, failed and scanned 0 times; the arm is gone from the UNION, its first arm the body (sql/bind.ts contradictoryClass, emptyArm, keptArms)",
				since: "2026-11-24"
			},
			{
				token: ReplayToken(
					"test/pg/physical/serving.test.ts#everyRequestAGeneratedWorkloadPlansIsServedAndEveryIndexItCreatesIsNeeded:-:0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.0.0.0.0.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"a take seek on Rel2x0 ordered by field0 descending, completed by its key Bool ascending, beside a take seek that binds field0 by equality and orders by Bool descending: one index on (field0, Bool) serves both, field0 holding one value within the second seek, so any direction serves it, where the engine directed the second seek's fixed key as its order and put the two seeks apart, creating a second index on (field0, Bool) whose keys run one way, which PostgreSQL did not need",
				since: "2026-11-24"
			},
			{
				token: ReplayToken(
					"test/pg/physical/serving.test.ts#everyRequestAGeneratedWorkloadPlansIsServedAndEveryIndexItCreatesIsNeeded:-:0.4.1.0.1.0.1.0.1.0.0.1.0.1.0.1.2.0.0.1.0.1.0.1.0.0.0.1.2.0.0.1.0.1.0.1.0.0.1.0.1.0.1.0.1.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.2.0.guu.0.0.0.pa8.0.0.3.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.1.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.guu.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.1.1.3.3.0.3.0.0.0.0.0.0"
				),
				reason:
					"Rel0x0 keyed (Bool, field0), Bool a boolean, beside an equality lookup on (field0, field1, tick0) that stops at (field0, tick0) on a join key's index: the set apart asks field0 for 4 rows a value, and Bool, which holds 2, halves them once, so no number of values Bool's type holds brings the key to one row; the declaration leaves the key at 2 rows, carried by its own unique index, which PostgreSQL prices at one tuple whatever the statistics, where e637d8a3d refused the workload, asking Bool for 2^2 values (physical/statistics/exponents.ts carried). And its read's second rule, `Bool = true AND Bool = false`, reaches the binding folded to `WHERE false`: PostgreSQL plans no read of that arm, where the binding carried SEQ_SCAN and NO_GATHER of its scan, failed under every pg_class state; an arm holding a conjunct that folds to false is gone from its UNION (sql/bind.ts constantFalse, emptyArm)",
				since: "2026-11-24"
			},
			{
				token: ReplayToken(
					"test/pg/physical/serving.test.ts#everyRequestAGeneratedWorkloadPlansIsServedAndEveryIndexItCreatesIsNeeded:-:0.2.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.2.0.1.0.0.0.1.2.1.2.1.0.1.0.1.0.1.0.1.2.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.0.0.0.0.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.2.0.0.0.0.0.0.8ff.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"a read of Rel0x0 at `Bool = 0 AND Bool <> 0`, its whole statement's top level: PostgreSQL proves it empty and plans a Result of a false one-time filter, no scan, where the binding sought Rel0x0's key at Bool = 0 and read the `<>` in its index scan's filter (Law 2, v1.bool, every pg_class state); a top level its own conditions prove empty reads `WHERE false`, its reads unplanned and unadvised (sql/bind.ts contradictoryClass, Binder core)",
				since: "2026-11-30"
			},
			{
				token: ReplayToken(
					"test/pg/physical/serving.test.ts#everyRequestAGeneratedWorkloadPlansIsServedAndEveryIndexItCreatesIsNeeded:-:0.4.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.2.1.2.1.0.1.0.1.0.1.0.1.0.1.2.1.2.1.2.0.1.0.0.0.1.0.1.0.1.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.0.0.0.0.1.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"two identical rules of Rel0x0, each a count of no group over `r.in(v1, [])`: the empty list is false whatever v1 is, which only the lowering decided, printing `false` in a level above the read's, so the binding advised reads PostgreSQL never plans; TC21's draw also negated Rel0x0 at the match's own terms, whose NOT EXISTS read, SEQ_SCAN(v1@r6) and NO_GATHER(v1@r6), matched and failed under every pg_class state. That negation is a vacuous arm grizzle refuses (check/checker.ts #vacuous), which the generator no longer draws (oracle/public/generate.ts impliedBy). The simplifier decides the empty IN false (registry.ts inMembers, simplify/boolean.ts), so the filter is the empty relation, and the fold and the union over it with it: the read reads no stored relation and carries no advice",
				since: "2026-12-01"
			},
			{
				token: ReplayToken(
					"test/pg/physical/serving.test.ts#everyRequestAGeneratedWorkloadPlansIsServedAndEveryIndexItCreatesIsNeeded:-:0.3.1.1.1.2.1.0.1.0.0.1.2.1.0.1.1.0.1.0.0.1.1.1.0.1.1.1.0.1.1.1.1.1.0.0.1.2.1.1.0.1.1.0.1.0.1.0.1.0.1.2.1.1.1.1.1.1.1.0.0.0.1.1.0.1.1.1.0.4.1.4.4.2.9.93.89e.kze.1.pnz.4.1eaa.geo.n0h.p31.omt.cob.68q.69p.rxk.16xe.6ro.zw7.10on.3.hsr.2ef.7em.2ol.78.17wh.u7p.4np.10qa.14wg.nrl.p6w.1bj6.14a7.ek0.w7b.im1.nt.gja.2kr.1ap5.b08.14m8.297.d2r.p83.fwx.1d2f.9bu.0.19m2.ljr.1cm.140q.7zw.1845.hcr.7dg.136g.iiz.dzk.12ng.1.2.173b.1cld.167x.xfx.7oc.4s.17te.2y4.12wj.gy3.5d.15m4.q06.d3l.7hv.1bx8.r71.uoj.1ekc.3sc.r4z.20x.7x1.19ij.uob.cew.ywo.q0q.1e1i.129n.2ub.f9v.eyc.s82.0.l6.bk0.nmw.1g5.zr8.mzc.1a75.15ys.1ek4.e9i.57v.2.2d.84t.tzd.pbl.1jc.5cl.8n0.1081.y44.107k.kk.1bnc.vr8.glh.tcs.0.1.16az.17nk.sy2.fdg.ivg.a29.1byu.1.ys7.1.1.tua.kwo.n2.0.0.1.14a.78u.1eei.3.asp.qrq.k95.ios.p7e.1723.cru.d9m.at7.1.hk.8zt.1aah.165j.27z.aac.6sh.1.5w5.93g.6ga.141u.1.70p.192p.3k5.hij.kau.91r.1cnb.pt0.buz.zkf.lhs.14yl.s14.1974.13dw.126y.4t6.nwf.lus.11hh.13sm.70d.lt6.1cvz.kve.cx7.17w8.qki.12h0.nna.5yk.1.b3q.n5w.163a.xfd.dzd.yui.uoa.1ehx.2.185n.101q.c71.1a7p.1c7q.18yo.fzp.9c4.1.hv6.58s.17fq.dth.9em.lqq.8vj.wwe.br.g.nph.yyd.phx.6th.x4b.z2g.8cm.ys2.1ek8.161l.2.77d.1egz.ggt.19j5.bja.rp5.21m.bsf.3hb.1bp0.znc.1co6.2lz.62x.823.uto.9q3.1dp1.gsh.unq.bel.ua.cic.pdl.1eke.b49.1egn.10fp.zer.pgk.ayw.1.erd.10tq.cma.5im.2.9.4.1bjv.190k.15sp.sjb.9g1.lmf.10dv.glw.ntd.1ejt.ngz.41f.x0o.hmk.b3o.1bm8.vqc.144w.sbs.3.25g.96m.1cel.1081.8bk.12w6.12ew.342.1dj9.8z1.19gf.2am.by7.m7b.czf.ddr.mep.19gn.g47.ya6.1ekf.f9o.uej.b.tzj.qxs.1az.18mf.svk.898.1ekf.wup.197n.qna.svp.bk9.fgf.1dtn.1av8.kbg.1.5g8.1d0.1a.16zh.jx8.1.11u5.1.19yy.1b04.v7j.2j.1air.1.5ww.0.1.108i.1a2a.1.1b3b.sxk.19no.0.1.1ekf.0.2.534.1fc.8xg.o49.gkj.yap.1byn.gir.ri3.f2p.0.6vx.jty.x1b.1.wlg.11mj.64k.xkx.1di7.1ecb.1159.2.rdh.fkf.tbu.1bj8.m0i.1588.ia6.uus.2.sm8.fmo.dn4.hiu.u0p.9bn.oc3.ijo.dax.81.eg0.ay9.1cpu.sb4.15g6.s.1a2h.12le.e3.1ek3.1clw.lac.h5q.t8n.j82.a9r.1a7c.0.1a6l.log.1cbg.bxa.1anq.1.18x7.qng.11wu.fzg.1.15hw.fq0.1afc.uod.b.f7l.8l5.xwa.efm.c9i.zgv.1d7u.wq3.17vb.1ejs.xja.pbk.l7r.yr9.95e.zc4.12ku.1aw.2.1842.fvk.cim.3t2.p4b.lzk.1a1w.ehf.eh2.1ekf.1869.18vt.14ll.2.1bl.1agm.p81.p0a.11g.if5.10d8.vqa.1.17fe.y6n.o0r.eu2.du7.11me.6vz.14q3.ve0.gye.td6.x2r.lhb.2.auz.130o.fdr.i75.75.1abb.7az.14x5.18lr.12v1.kzc.13py.iwc.41i.hjy.rse.a.f9f.139h.stm.jhy.tsp.14qu.cie.13mh.rky.6g.fi6.zvc.ndj.13me.5gy.hw7.zn7.179.1c8t.yfk.1n4.xad.1a58.141r.gw7.1e4x.ual.eb.r8o.6ij.sah.nvv.139m.h4d.aj5.n4l.1ei4.fhf.10uv.da2.1182.2b.anf.g2m.rzc.0.0.1.12dw.0.2.13pw.1ekf.xkl.fv6.1.q1t.1ek9.1ati.1.wgz.11e5.0.2.n4v.10bg.9i4.14we.1cm1.gsf.g3n.u99.vti.1j5.3em.em0.bvu.3kr.f0q.z08.s.s59.3u2.x6c.3gg.1e2n.103m.3.8z7.1ek4.19hl.cq7.ttx.i9p.150g.yz0.zzp.2.1ru.3kl.rln.3f1.1eke.1lw.rn5.vzx.1.6wo.k4q.j.m74.prh.2.94n.19f8.1asa.ydx.10d2.b1z.oet.jlg.5j.p2f.l5g.1bk2.179r.z61.2fk.5.lta.msc.4k2.ped.pfz.817.1avr.vwm.a8i.1.56g.vhp.soh.vke.a3y.1bah.lfd.1e71.2.1ekf.dd3.enj.5ba.14x4.2c1.13he.1c9v.2.byy.err.ha.12nr.1e1u.bqh.18ap.7ey.b58.a6k.9g3.12t6.1j.9r1.4bk.164t.5y7.9t.h32.h32.14bu.1cfu.gxp.1eke.e41.cvi.1bmb.t8l.1dqc.1b4l.xi5.hmd.171k.1j6.16y8.81y.14ho.aq4.6ot.166h.w4k.1ei5.izn.tp8.ib6.1cl5.1avy.1ab4.t8e.1chh.bqv.12lr.1dvn.nu6.88p.163l.2yq.4vb.17ls.sy.13xj.7xq.bv.1bt6.al.3jl.10r1.k59.fhc.1004.1bem.9jj.c8m.f44.1e0p.514.ba1.9e.unb.16t2.te1.1eiu.beo.ihx.1.0.1.1.1.0.0.1.0.1.0.0.1.0.0.0.1.1.1.0.1.0.1.0.1.1.1.1.0.1.0.1.1.1.3.1.3.1.0.1.0.1.1.0.0.0.1.0.0.0.1.1.0.1.0.1"
				),
				reason:
					"a range read beside a membership on the GiST index both bind: TimestampSortsupport keyed (Order, Hashoidvectorextended), Bool a range4 and AnyrangeIn a closed handle, its nested attachment ToBin reading a second occurrence at `r.in(AnyrangeIn, [Green, Green])` beside `r.allen(Bool, intersects, <the first occurrence's Bool>)`, a range the level fixes, on the GiST index of (Bool, AnyrangeIn) its requests create: the read binds its Allen relation through that index and its membership as its filter, since GiST searches no array (sql/bind.ts classified `allen`, its equalities alone). Re-derived from the kill after the kept case of Overlaps' JsonbPretty no longer drew it: the property's own space drawn under 3,000 seeded choosers at 82b56871 (source.ts randomChooser of random.ts wordsOf 1 to 3,000), the binder instrumented at that equality filter, reached a non-equality binding beside an Allen read in this one case, seed 643 (TC21, 2026-12-01)",
				since: "2026-12-01"
			},
			{
				token: ReplayToken(
					"test/pg/physical/serving.test.ts#everyRequestAGeneratedWorkloadPlansIsServedAndEveryIndexItCreatesIsNeeded:-:0.4.1.0.1.0.1.0.1.0.1.0.1.0.0.0.1.0.1.0.0.1.2.1.2.1.0.1.0.1.2.1.2.1.0.1.0.0.1.0.1.0.1.0.1.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.0.0.0.0.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"two rules of Rel0x0, keyed by Bool, each `r.pointIn(Bool, range40)`, a condition of its own row alone and of no parameter, read whole: its Seq Scan read 167 pages, past the 14 of a keyed read by its own conditions, with every table skewed, never vacuumed, counted empty, analyzed and large (RED-D2). A whole read's conditions of its row alone are its request's predicate (sql/bind.ts rowConjuncts, sql/requests.ts AccessIndexRequest `predicate`), read through the partial B-tree of its table's key at that predicate (AccessUse `predicate scan`), whose every entry is a row the read admits",
				since: "2026-12-03"
			},
			{
				token: ReplayToken(
					"test/pg/physical/serving.test.ts#everyRequestAGeneratedWorkloadPlansIsServedAndEveryIndexItCreatesIsNeeded:-:0.2.0.0.0.1.0.1.0.1.2.0.1.0.1.0.0.1.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.0.0.0.0.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"a take of Rel0x0, keyed by Bool and by field0, a handle of 3 values, so its heap is one page: `ORDER BY Bool LIMIT 1` read through its key's index, which grizzle reads a take by whatever the table's size, read 2 pages, its index's one and the heap's, past the 1 the page law held it to as a whole read, a scan of no condition, under every pg_class state (base d2fd89d4 alike, on the rotating stream at seed 0x0ea2ef34). A take asks its first rows in its index's order: the Limit above its scan asks the scan only the rows it takes, which stops it at them, one search an evaluation and the rows it returns, so the law bounds it as a keyed read (test/pg/physical/page-law.ts Demand, asksOf `Limit`)",
				since: "2026-12-03"
			},
			{
				token: ReplayToken(
					"test/pg/physical/serving.test.ts#everyRequestAGeneratedWorkloadPlansIsServedAndEveryIndexItCreatesIsNeeded:-:0.0.e.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.0.0.0.0.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.xpn.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1"
				),
				reason:
					"a DISTINCT take of Rel0x0's tick0, `r.match(Rel0x0, { tick0: v0 }).find({ Bool: v0 })` ordered by its heading and taking 3: `SELECT DISTINCT tick_0 … ORDER BY tick_0 LIMIT 3` read index-only through the B-tree of tick_0, whose Unique passes the first of each run of equal entries on to the Limit, read 157 pages of the skewed table, past the 109 of its heap the page law held it to as a whole read, a scan of no condition, under every pg_class state (base d2fd89d4 alike, on the rotating stream at seed 0xc373c896). A Unique reads its input lazily, so the Limit's demand reaches the scan through it: the scan stops at the rows the Limit takes, each duplicate the Unique passes over among them, and the law bounds it as a keyed read (test/pg/physical/page-law.ts Demand, asksOf `Unique`)",
				since: "2026-12-03"
			},
			{
				token: ReplayToken(
					"test/pg/physical/serving.test.ts#everyRequestAGeneratedWorkloadPlansIsServedAndEveryIndexItCreatesIsNeeded:-:0.3.0.1.0.1.0.0.0.1.0.0.0.1.0.0.1.0.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.2.1.0.1.0.1.0.1.2.0.1.0.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.1.0.0.0.0.0.0.1.0.13bx.0.0.0.2.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.guu.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"an array attachment of Rel1x0 at `{ Bool: p.column0, field0: p.column0 }`, both its float8 fields its parent's field0, read whole at its row's own condition `bool = field_0` through the partial B-tree of its key at that predicate, its rows hashed against the parent's DISTINCT field0: its Index Scan read 1 page of the partial index, which no row of the skewed table enters, past the 0 the page law held it to, with every table skewed, never vacuumed, analyzed and large (on the rotating stream at seed 0x3a028e3f; main 4a43a7ad, which builds no such index, reads it by a Seq Scan of 109 pages, past 4). The plan prints no condition of the scan, the planner dropping the `bool = field_0` its index's predicate implies (createplan.c create_indexscan_plan), so the law keyed it by its Hash Join alone, whose other input it never read, the hash table empty. A scan through a partial index is conditioned by its predicate, a keyed read by its own conditions (test/pg/physical/page-law.ts conditioned, RelationPages `partial`). At main a2513c04 the attachment groups its child below the Hash Join, an Aggregate (or a Unique over a Sort) between the scan and the Hash, so no join condition reads the scan's occurrence and the law bounds its 1 page as a whole read: the partial index's rule has its witness in test/pg/physical/page-law.test.ts's measured `predicate` run, and this case holds the read served",
				since: "2026-12-03"
			},
			{
				token: ReplayToken(
					"test/pg/physical/serving.test.ts#everyRequestAGeneratedWorkloadPlansIsServedAndEveryIndexItCreatesIsNeeded:-:0.4.1.0.1.0.1.0.1.0.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.2.0.1.0.0.1.0.1.0.1.0.0.1.0.1.0.1.0.1.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.mh4.0.0.0.1.2.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.pa8.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"Rel0x0 keyed by a text field, read through a relation parameter over its key, which its statement binds as a binary text[] (codec/bytea.ts textArray): the page law runs the read by EXPLAIN EXECUTE, whose arguments are literal texts, so the harness threw reading the parameter's text before any plan was read (on the rotating stream at seed 0x2b9eb23f, at main 4a43a7ad alike). A binary parameter now goes as the array literal PostgreSQL's input function reads into the same array (test/support/wire.ts paramInputText)",
				since: "2026-12-03"
			},
			{
				token: ReplayToken(
					"test/pg/physical/serving.test.ts#everyRequestAGeneratedWorkloadPlansIsServedAndEveryIndexItCreatesIsNeeded:-:0.3.1.1.0.1.0.0.1.2.1.1.1.1.1.0.0.1.1.1.1.1.0.1.0.0.1.2.1.2.1.2.1.0.1.1.1.1.0.1.2.1.0.1.1.0.1.1.0.1.2.1.2.1.0.1.0.1.2.0.1.0.0.0.0.1.0.1.0.0.0.3.0.1c.32.j8l.uvu.2.4ev.2.laz.fl6.1s.71u.yun.134l.ptp.4.ngu.ies.x9d.9ub.b5r.k1f.o6n.by6.yf9.yt0.sr3.5u5.1cl7.3.1eke.114j.k1r.w25.9j9.1b3k.qqr.14s2.10q5.7ah.14m.q2y.14yn.q84.9u6.10tt.h5n.1bbc.33v.2kk.1dmi.mpi.p7y.117h.tpx.t95.mgy.u8o.c91.1e8t.qtw.m0a.zxt.1dzw.z68.81o.6f9.veo.1fs.13si.1dym.yzf.562.3.1e0f.qqw.14dh.13dy.klg.1ek4.ocd.jh0.hcp.1dpj.2.6oc.m08.oxi.18b1.2bt.p8z.4ml.r3h.15yp.4lr.12uh.95c.15tx.36x.l91.9ga.1ek3.ypj.18ui.1732.l63.21g.1x.14qb.82i.1c29.g31.16mz.3.3.f0m.1dgz.194u.2io.gj4.2nm.e.7x7.cms.h50.100k.5e.zfr.bub.cff.u58.nvs.3i.lvn.po7.odu.wfy.vcu.1e3n.van.sdd.96x.1ann.drb.149k.kzm.11vn.17t6.wob.11pw.1dh1.1dqc.2ef.iuj.6nu.lqi.6qa.10x4.1ekf.zmo.0.89e.1ej5.13cr.1wq.166v.kgz.udj.nes.msv.36o.4qa.12s6.17xi.gm2.o.11v8.p23.3a5.18sb.1128.0.r8m.19w.qr.12jm.pz8.g4i.idu.zie.h.bwf.g.u1d.116k.ecg.1d2q.abg.d.1apt.bw2.kde.5cq.oq9.yoo.rsw.fvk.1a19.1.1dku.tk8.xa0.11lv.aml.0.0.1.ngs.mmd.16dq.1.1e4g.1hz.1.qov.0.2.1bxe.1ek3.186g.1ek2.7s2.f7v.gw.1229.ovc.qo.0.s9t.nf3.1dv1.3.hjw.am6.rg5.iwv.19gd.8v1.8gj.n4m.15x6.2.15e9.qal.urh.1eke.1ekf.992.h0i.kl9.1.miz.1ata.6.1bvj.1711.15nb.18nj.13t3.pcd.hxf.1eep.220.lns.15iq.15zy.1dex.dh.tfa.adj.dgd.1ejq.3kk.7kg.q42.17bc.11kx.pgz.18n0.zow.jr5.l7w.1.4qq.xr3.8ar.u37.bd3.13dd.a8k.c66.0.xxu.q8a.101r.18x5.f84.m9h.2.ito.15r3.1515.1cm8.e8y.191s.nat.sgg.ixq.13it.tgz.835.n21.ja9.kom.195m.syf.1ou.1ejw.1agy.lly.chi.km3.170i.0.93d.zg7.qrx.2.n8b.ke7.25r.y0a.2.wi.hrc.29.vob.re8.19wu.1e16.17ya.1cuy.hph.15pc.k56.v5s.4xl.1dra.1dmq.9or.42k.nq.138k.3bp.4pb.183p.bc2.ng3.d8b.1clw.1dt4.awv.1e3p.1k.fwe.ha.7jk.6.10z1.1230.1doc.18rm.lsx.tdj.kn7.3om.1e17.zi9.5.r57.wrn.13m2.11ur.qi1.2oc.8ke.3j6.1eke.s.z98.32o.21b.gn7.fe5.pow.1.5xb.v3z.183p.s34.euz.1.nqx.k33.18ng.e7i.qoa.gdv.s04.1.15ar.0.1.g.zhm.1.1cir.ur6.k4m.1.3xf.cj2.1.1cp9.0.1.8n9.sjt.14ca.3oz.zr3.0.15lb.1bh7.m3i.3.jio.c62.23m.evv.emn.ngf.b.1eer.130b.2.fvy.if2.13t9.4kz.15w1.r98.kng.wm7.1.1ajz.10rr.n2p.50.11o7.o5t.l3r.s1o.808.79b.du9.e4.1b08.4md.8q9.1b00.4g2.9y.2l.11ol.3yo.19m0.1e0p.be2.15gs.3wp.59f.7gt.oh9.1b1r.j8g.0.os4.14hv.4g6.0.1bf4.b0z.o2s.ja1.13n9.6sb.1.dkb.wyo.fx5.p70.1ble.nx.mft.rim.i4f.4dy.9pm.19t8.m1z.3.hs7.ree.h51.15vv.vtg.qeq.15ph.1e4h.1cdv.3po.ny2.195q.27y.7g1.byl.16kx.l6m.pef.lgo.1bjk.i30.eit.pkd.vte.n0f.19en.fk2.h75.xtl.stw.d1z.1ei8.dr4.96q.2w.in0.11uc.s3.qyd.12zv.1a5i.1sk.fbv.1bcn.bym.o38.uf2.rwk.ea0.1bxa.11ov.z1m.hf1.e1l.4y7.1cdp.4.14i7.34j.12he.65u.bal.okh.1c20.b5g.1nl.798.r44.g.12hd.ykd.1m8.3hf.lmo.v8w.98e.qff.19n1.llf.etm.i3b.124o.15nq.2fv.aki.0.7s1.12fq.1d8d.svi.r9x.uhi.18pa.2.e6.4ts.7qa.1bgc.zqo.ow.gag.fv3.14cg.s.0.1.1bz0.0.3.sg0.9f5.mur.1daj.6vm.1c9b.1.1d8n.c5k.6f0.0.0.2.1cug.isq.i6s.8c1.9wl.1e.i30.ph5.gcw.qpu.n.ccv.ebt.mkf.18l.1c84.1eke.x4d.1ekf.6h8.shj.97z.ao2.1.18t2.13j8.9sh.o8s.u20.19ic.d0m.1.ego.3l4.lza.led.1.qrq.bm0.2g.j63.184o.197g.s9j.rar.m53.grj.gsv.1dia.13tn.6le.cw9.xhi.an9.18ut.fl9.1690.8yd.j9l.1bfs.0.f29.193x.zh5.apr.ffw.11fz.1348.1.1mg.lop.mps.0.sto.19mk.10h7.c.3.5ec.1983.j.j9o.13gz.2hx.j58.20z.hbs.1.1d1s.1984.1ekf.56o.i5e.ic0.in8.16a4.1dcj.1bz7.dde.faz.0.3.6tw.mce.vwg.10i5.13kp.8r1.9e8.14v.12zr.4dh.u8j.1ces.z1q.1a24.528.1c8u.dxg.e4j.e36.11r.fk3.12v7.1awh.1e0g.1b5.klw.1eju.aot.mqk.1aj4.qcw.qw2.17s1.n3g.10ay.1anf.hsq.1d30.xim.2zd.3x5.1d.a7c.14ha.p36.ag.wrn.177s.jxd.kq8.kb1.fld.1eke.wuj.34q.vv0.n6g.tt4.t9i.24.v5e.zjr.iqv.sf5.vb4.1eea.60.hgb.bga.sb0.1d4z.6d9.uxc.p4q.696.135j.1dfh.miw.ris.ors.a4c.ffr.1946.q3j.9pj.141s.1.5i6.8j.1cya.19jc.ke6.4f8.2.mu5.xu4.lty.8e9.gb0.1alh.1d1f.1e31.emf.9a0.1.i4a.0.l43.16e.g6f.1613.oxe.0.0.0.0.1.4vq.jd0.hdb.2m2.4o8.4h0.ehk.ziq.alu.i25.ip7.s81.k7s.0.9xb.c2l.16vl.g2t.1eke.sde.2.xf4.13xv.2cl.10of.142g.kzd.3r2.qis.1.xpl.5cu.5wf.sah.cmo.3b.ozd.rwm.yvc.17en.6vd.104g.ovr.q5q.15wj.2io.db9.1ny.198w.qyu.2x7.p8l.9z6.3iq.8a2.mrh.e.zxx.ijp.115c.1dzl.2.r1o.wbr.vcn.k3z.i3m.11xf.1b71.sv0.1.45p.79w.1ekf.1eke.3.7.qjz.u59.18rl.1ekf.bss.9l7.jv0.ecr.1.1ek2.1b7r.12zt.lk6.igr.sck.1ci3.177u.6wz.1.156x.uq1.1eih.1.av4.f21.12qh.5q.ryx.e6p.987.0.19gg.1dr6.r9c.59t.s8h.wzi.4bi.dfu.wat.7v9.uvz.2lc.1b1l.awc.1eke.nhw.ag2.wmb.8i7.nko.156h.g6v.1e9d.0.0.1.f56.0.2.dao.1b6l.l7o.7z0.1.5nf.eo2.1b6.0.0.1.iy9.14cv.1.mgx.146v.c5i.1ek9.sg0.1646.8b9.1ef8.rsx.17ll.3.b45.lt4.18c6.6ds.qaz.10hl.12h6.18vy.ij5.1.135w.wrv.h71.h15.1.ac9.19ya.11u2.16qt.84r.rac.qeq.xyl.cny.jtz.183h.198z.9cy.knb.b5x.1a4z.100z.li2.imf.13yt.iak.1ade.1d6.8zs.lkf.x7z.1d2z.q50.w4w.emx.xqq.2.f9j.6fz.17q9.u0n.y9j.102k.1ek8.c12.cri.185d.1cqe.zym.8lj.3.1ekf.mqr.vvo.1cmc.591.aob.1dpn.o6w.j9t.2.16s8.62b.1b5w.yrq.19py.1n.15jv.4z4.2yo.10sd.fv7.1aa5.1ekf.1af3.3le.e69.17an.16ek.1al9.c8v.myq.1ejx.1126.172w.1eh8.1.zyd.1ekc.b4n.k8v.ypo.e9g.78r.14nr.11e9.1.k4y.780.1bjp.zax.18zd.32b.nu4.w6j.1e89.ms4.16es.d2c.svs.hgr.fxp.hgs.12pp.ow8.z3r.136v.39a.2.1eka.t.12fa.17j6.cyf.1312.1eac.3v.762.wrw.0.0.1.19gr.cqm.1bb2.1.abt.i5r.0.1.0.12js.13.1d4b.j35.bqe.2.mth.16zo.14m3.1ccr.1e91.7u4.1.1xk.kax.1ekf.ap0.74m.1eez.1k4.2.iwg.115v.1arc.gxv.mza.txg.izc.1145.1.g5e.13t7.1e7d.n9p.url.jbf.111j.1e4u.7ee.f48.1b3f.9hl.vev.9o3.iim.1edb.les.oji.oxa.khy.18x9.1b4u.pqv.t6i.70u.ubm.19l9.xg4.171h.jvv.bg3.1.aeo.1eke.ipf.5fh.5q6.gba.1ccn.z8y.1.1drz.1dux.a8p.q.1460.1aej.1ekf.2.dbz.d68.126q.1a9n.a9n.1952.zb8.dc2.128b.16m.g5z.1aml.5ia.4v.120p.9eu.9bl.4p0.qcv.101h.1apq.18z1.518.l2d.1.l0m.6hu.x5x.dzz.m6b.1ekf.1aqp.1apd.trb.fiz.qne.10fn.1ekf.929.9eb.hpe.18a3.1.1bo1.168l.zfl.6qu.2.e79.kjh.16pw.64c.y5m.ios.mj1.cb2.19iv.h2z.qtv.1dj4.1byc.18nf.bek.153c.dch.a.ywf.1e96.fe2.16vm.13vy.stm.heb.3ap.omc.kts.13sa.14dy.1cd5.5l2.vxv.dwr.7ku.2p.6p4.160r.1ek7.1ekf.11wp.xho.150w.zzf.17yf.baz.19.162g.4im.m8z.1cxr.t4j.xzm.ys3.7i4.h51.5mc.dos.guh.qm4.0.z1s.0.0.1.uej.0.2.3.1eih.ued.yeo.0.1.bf7.siv.1.1ef2.1.0.g6n.or6.uf5.0.t1v.yis.284.pw.bwa.cry.1.vl8.jk1.wmm.1745.1.jx4.1eh4.1c0t.53a.mx1.hjh.4jo.i7r.4ae.1ek8.rkg.ek5.15sn.wfz.0.wiz.14p4.jmu.5fs.1eal.jnv.1c9z.14fo.j52.b14.xy7.8.5gm.y97.11pb.1ekf.0.kbn.nba.1br3.1.16z4.aix.hrt.wvb.fsr.2f5.105m.1.yyo.uox.17xj.kly.eyc.nmy.15j.42.5vk.18sg.8zw.xy.kwz.1.91f.b9o.kan.16px.qef.1920.x8w.wlt.x8y.bdb.npq.mkz.9kh.lga.qdi.k1x.pqk.13g3.1dht.dcm.59.x8m.1cd0.zy4.1bq8.gfi.amg.1cy3.mhy.ds3.ztu.1.5q8.rfm.1292.nbe.1d14.0.1.ebk.1.0.0.0.0.52e.9ch.1aiw.1.dpb.cof.8k.a2a.gx8.eaw.ar0.2.su5.199v.fls.oa.s8g.zk9.12gt.1d4u.2.yto.16ho.sgf.17xq.1ek7.xbr.g7p.nfu.em8.13x.16dt.4.mi.191x.18iy.t0s.7zt.189m.a64.dcc.nlf.8li.4um.16s.1cg2.ifq.viq.7cr.17kz.8ik.15e1.hno.23l.btw.2pr.ji.16k3.xn0.10u1.wt.1bpc.boi.ygv.10ji.1btk.1crw.qdw.1anq.1140.11h.0.8ox.2ss.z9z.12vd.18gh.zen.423.zt7.22k.1v7.1chb.0.hy.so7.1bdi.2.1eac.1ekf.1ddb.7ip.sda.j8a.0.9j2.1.i9e.1ejc.1ekf.m14.17lc.nv6.41.e.t7y.2eh.jn0.a4n.13qn.n5o.r61.g6f.agh.4hp.6qp.vux.kbc.2.10w9.aog.1avc.1e99.9fg.7is.gre.1wt.ha0.1dsl.hzh.6gl.ch1.snw.s9v.12hu.11e5.9o6.16qz.18s5.81u.bv.49p.xni.4i0.14ww.i5i.iir.qq9.nj6.fij.1663.6k4.k02.fv2.5wk.1cmt.lcf.a73.1ekf.19pl.1c2r.12wd.195d.ssd.1bqs.bu5.jii.te8.shk.15v4.14wc.x0z.59u.bb6.j5y.1ch0.17.o01.12qw.1ek6.4qf.1.b1g.5y.c0m.0.9pf.1.gcf.3g8.77s.12wl.opr.yqt.122y.1.p3z.0.3.134f.nia.11n9.m.t3y.1bbn.1.75m.nk.vqc.1.a99.1e5b.0.0.14w9.yve.cjs.1.3.1ek6.3sk.1337.sij.dfm.hv.1.dnt.1cke.sjk.t.2.3pe.18c0.xop.snn.20u.6.d1k.3gh.2ds.13ao.n8n.36g.kgv.2cq.1.1d0y.1ctz.1ac0.5ad.10sk.182r.73e.rhn.1904.emw.1cyg.13gq.j1x.1558.14qd.163u.rt3.hrs.1djz.w.1c68.ck8.2q5.rue.p6a.148w.1754.1529.6b7.33.v0d.ik6.y33.hlv.24.1a38.7fl.14nq.1bqj.7i4.1cxx.vdd.3.nen.a3x.lu0.bps.1.1eke.s47.szq.350.6kd.1ekd.r1w.1.1.1amj.z9z.og8.1cfz.3ma.abb.y88.2.7hx.fd2.kzq.qwu.t6.1bvd.c26.36f.3cd.vnp.p98.4xb.16h3.7z8.b75.1a7n.1020.19yd.126m.eby.1dhz.w3f.zxj.4hd.2.tqz.gv1.ufg.39s.7me.nkk.1cl6.1dsk.1dfs.14c6.82h.1a.1r3.i6p.10vw.li1.e4h.1dfs.pz3.bon.18o1.vvs.pox.mlt.31f.11cu.9p4.dny.l2.1ekc.mih.0.nf.1e7w.15sj.swt.12qn.m4r.spq.8c6.qev.okr.5ju.2qp.13qy.rcx.181g.wbo.1dfj.r9u.16tz.so1.1e6w.14mg.xn4.kgm.vln.1710.8da.uoz.682.qmj.xxp.ego.5xb.7sp.eua.v00.b84.10t5.z6l.99k.h52.120o.13zp.3kd.129q.f0y.6xq.1dot.19nf.5u8.13sd.1y2.14h6.12lw.151x.u26.5.17bp.1e5c.i98.7uy.9.18fs.1a7r.v6y.xli.1b2b.fds.url.ol1.bm.0.1.0.0.0.0.1.0.0.0.1.1.1.1.1.0.1.1.0.1.1.0.1.0.1.0.0.0.1.0.0.1.1.1.1.0.1.1.1.1.1.0.1.0.1.0.1.0.1.0.0.0.1.1.1.1.0.0.0.1.0.1"
				),
				reason:
					"two Dpow occurrences beside a PolyContain matched at no condition of its own, under the region's DISTINCT, the second Dpow's own variable read by `v14.tick0 >= p0_0 or v4.tick0 = p0_1` alone: PolyContain's existence test left the region first, its semi-join set directly over the region under that disjunction's filter, which the existence pass read past filters alone, so the second Dpow stayed a join operand, a CROSS JOIN LATERAL whose product under the DISTINCT hung the case past its 60 s of CPU (main 27fe57c2 alike, which refused the disjunction as a semi-join's condition). A semi- or an anti-join whose left side is the region keeps its rows as a filter does, so the next occurrence's conditions are read past it (lower/optimize/existence restrictionsAbove, Restriction): the second Dpow leaves as an existence test whose condition is the disjunction",
				since: "2026-12-03"
			},
			{
				token: ReplayToken(
					"test/pg/physical/serving.test.ts#everyRequestAGeneratedWorkloadPlansIsServedAndEveryIndexItCreatesIsNeeded:-:0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.1.0.0.0.0.0.0.1.0.5ma.0.0.0.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.pa8.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"Rel0x0's rows whose tick0 no Rel1x0 row holds, `r.match(Rel0x0, { Bool: v0, tick0: v1 }).where(r.not(Rel1x0, { tick0: v1 }))`, no condition of Rel0x0's own row and no parameter: grizzle reads it per left row (lower/conservative/semi-join/exists.ts), a Seq Scan of rel_0_x_0 filtered by `NOT EXISTS(SubPlan exists_1)`, each row probing Rel1x0's B-tree of tick_0, and the Seq Scan read its 109 pages, past the 4 of a keyed read by its own conditions, with every table skewed, never vacuumed, counted empty, analyzed and large (on the rotating stream at seed 0x1527967e, main 96476c2c). The filter runs a SubPlan, the anti-join's test of each row against Rel1x0's rows, a join the scan is the outer input of, so the scan reads every row whatever the plan: a whole read, its bound the heap's pages. A filter conditions a scan's own row only by a top-level conjunct that runs none of its SubPlans (test/pg/physical/page-law.ts filtersOwnRow)",
				since: "2026-12-07"
			},
			{
				token: ReplayToken(
					"test/pg/physical/serving.test.ts#everyRequestAGeneratedWorkloadPlansIsServedAndEveryIndexItCreatesIsNeeded:-:0.0.17.2.1.3.2.2.1.3.2.3.0.3.3.2.2.0.1.1.3.1.1.2.2.2.1.2.1.3.0.2.3.1.3.2.1.1.2.3.3.1.0.2.3.0.0.0.3.0.1.1.2.1.0.1.0.1.0.0.0.4.1.4.4.0.7.b7.vtg.9g3.2.1eke.2.i8.7pn.o94.bq2.14sf.128i.1ekc.2.1bbz.1ekf.4.n2j.15na.joo.63w.tpr.xsw.fz9.cqj.1r.h7p.uzy.14zg.fvc.1hz.wzz.maa.5vk.llo.y2m.17nk.1dhj.14ks.4k5.tpn.1asj.qbz.3.ged.j4g.109z.y7n.dd7.14c5.l3v.dyn.uoe.1dq2.4.1b49.sup.1c7t.ma4.a7t.4re.th.5.5.9n8.e6f.fvl.hky.lbu.tvi.11gd.17bn.p45.191r.iy7.xxr.5d1.13gk.1c6o.g55.17i.1eke.9be.7p.s23.iwg.1aeo.17c6.k65.fk6.d1b.j61.1ej7.1ekf.1dbh.a2o.1ejs.15dz.2e4.xlp.p7n.4cl.o63.1ef.ql6.imo.wef.1f5.b2j.e3r.1cv9.2.3.aui.jzb.17fx.b7x.6b5.jyx.19s2.w9j.ip0.p.6cc.oax.10yq.z9p.163r.o7p.189.qh5.rsz.16mr.1cmj.7dx.18r3.w41.1ahi.4.xy1.579.7.0.h88.w3.291.udv.hzi.drg.mei.77.11ci.58q.58j.ls9.1e0w.1t3.1dp1.neb.thu.hru.7on.19nm.mjk.zmk.isw.6.h6o.13cy.g8g.u21.5n1.1ama.nyp.k4v.c9t.6ep.uay.xt.l41.zk4.3fv.bs3.pcg.lsd.qm0.eqw.vzi.omc.h3m.ebh.1dzo.ajt.15lv.1q8.1ecy.1ddq.14zl.10vs.1ekf.c48.r6y.eyr.0.9rm.1xo.0.1.1dk7.1d6k.ziw.wdy.h5g.18ng.1ei4.0.1.z0k.vpb.9u8.0.0.2.txx.ayh.11n.2dh.zkp.8vb.ig3.i22.0.132f.2sp.ich.id8.1aes.1ax0.1cdx.q28.ybr.are.7kk.tll.5e0.30y.0.o9l.oat.z8l.jhx.598.1drl.2.49p.3hv.s9c.nnr.1e3b.w89.1aca.sys.2.iak.hbj.whd.q9.0.18o4.cfl.st0.12a7.1d0t.8r.cmo.ar2.2eo.12cq.wm6.o2d.kh2.pav.0.1d3w.160w.d0z.1ceq.b81.kec.j7o.omu.18fc.vsv.39p.93r.17y8.2b.17gp.vbz.46k.1eil.4lr.viw.kvz.1966.2x.636.f8t.4rq.yrd.da2.4.6gd.13e7.3re.zfj.34j.e87.2lw.c5h.181c.7t8.1426.18k7.1ekf.1.h4.1e1n.1bdg.vx.11c4.dvj.laj.74c.0.qzn.e3e.bkv.1656.60r.107a.2.15jf.c1z.aej.sye.m0k.10if.1ct4.16b8.mf5.1a4g.a5z.x5b.ezt.se.kck.19t7.1eke.uj1.gqv.17i2.euo.7pm.yxg.19uc.2.1438.v7e.1ecl.1ekf.14w0.5ce.1ek9.m9g.10ug.a3d.18ws.118n.3.nkq.1853.gea.vfv.vmn.f5j.6nb.xtt.gdu.wdf.a0a.t29.cgr.b.pv6.x47.15do.taq.2.18a9.oj4.10nn.7.2.bwb.17ja.1ass.1ejb.32v.19aw.lb6.9cs.19ui.mjq.fem.u43.tv0.ab4.1ek5.ad8.d14.10h.820.ear.7w9.113t.ur.1bso.w6w.17am.1cup.azg.mlf.s3o.q38.5g9.v6f.p4t.1edr.ng6.dg5.12jk.tlt.11zf.54s.1cjz.leq.iqv.tzr.18r9.1eju.3dn.1ax1.436.167z.qvr.tms.195v.o3n.11ic.1b6c.njz.x7b.150k.mn0.k0w.1.c01.fit.18wt.b.2mf.0.1.egz.0.2.y3y.9ns.1du5.yvs.0.0.1.gry.1.2.12d.man.zh7.j0o.84u.1ebw.hnl.dys.9q0.3b8.e6.2ro.806.1ekf.r5i.s3z.5pg.2r3.1cwg.a3d.bn1.12rg.130r.1.1egm.1bcw.1638.ycr.grk.18ma.1eg7.1.1ejq.15p8.1ejt.18fi.1.hx.na5.18i1.1a03.b6a.65i.yru.1802.1ejz.1ei5.1bzr.117d.13ru.16i3.4vn.17k9.42k.ccz.70g.14wd.1.lva.3ho.6oy.tie.lzi.kra.4iy.30x.znj.x4u.2.mij.1oz.nug.65o.3y1.12bt.sys.sb5.1aeg.clw.vyl.90o.4ce.2.50p.q3.ot2.120f.fnp.18pr.1anq.0.1.9g9.s85.sza.1e79.mnx.uhx.87t.57k.1bzb.le3.1adr.7hc.3kn.1.2gf.k8r.19np.16xr.njc.a1v.1ekf.a5k.z9s.g7x.4pr.1eka.18f7.3y.lz4.a5p.u8w.wc4.1b2x.s42.4og.lgj.qu1.khn.ctm.roa.av4.xnr.qnj.19jn.cfq.2.1eeb.3pa.s8g.thy.hkm.wz7.1dme.13tl.jrc.1ekf.0.0.0.1.grd.7xu.0.0.tia.1880.6lf.0.hu6.94.4zt.lpy.13c8.180a.1.1blp.jkh.12x7.eed.2.1ekd.1eig.549.18u3.d11.16g6.xiu.6wc.13vf.0.9ml.wim.111a.59o.14iy.1963.5kp.160s.d9n.j93.ru6.kva.vzy.1chz.rdg.ez1.f30.tbf.6gu.142t.402.euj.6bm.10di.coo.t6q.gn6.17xl.2t.op.15kp.sqr.fv1.kpv.t4c.1d2j.11ty.17ge.119x.e1z.a2i.ar9.53u.trk.riw.zfk.q9g.fc.xik.g3g.6tz.7b1.2.qoh.fyr.xf7.scw.8oq.3r5.1b.1c7i.11je.9t8.9sq.8iy.ey.2.rs1.2ng.94w.14rg.fug.2kr.sci.ljw.1.4ct.7yi.12qs.1a19.y3w.1ekf.wb8.ptj.15yz.ohk.xcw.138e.w2u.1.1atu.127h.1e9m.o7c.a0g.1bf7.10r5.7we.1dww.mwk.pds.pjy.122c.ylr.1j2.18c.at2.oii.1azb.hc2.jw3.9d.7e0.1ekd.mqx.3f7.64q.9u3.mkm.a5m.pk.0.1.13ye.8iv.15lo.or1.0.dfn.na2.0.0.0.0.2.vco.vmv.54.hgv.19na.1dfr.1auu.j0p.fhh.14g9.1807.12w0.q12.kbj.1c09.wd5.ptn.jog.q1n.83t.s85.1cnq.14ob.2.14tm.v.10ja.zjk.ndd.17xq.s5i.rn7.2.xrt.4a.u47.jnf.zlv.151u.14tj.ngs.2.92o.15x6.php.1as.w6i.7u.9at.1dhe.1.1bcl.2v1.16fd.1987.qff.1ek1.1l5.tqm.n.647.gib.3wy.re8.6wb.utm.r13.101w.gns.4wx.gz3.1bym.b3n.14i0.4xc.pyd.1c60.fjn.zu1.ifa.w9.v7g.114j.122n.278.5ip.xbs.qxz.199u.foz.1b1f.19b1.rdj.ecf.gku.soy.16di.vaq.otd.1dxi.1aho.a9u.eva.1656.2.mle.vzb.2mm.z.19if.z2w.3gi.1edt.131o.myg.99i.19xv.8z3.2.hdd.1cpb.672.tto.ofx.18b4.5pu.2ha.2.iyn.nka.3qi.wco.p4t.mrb.y3p.1ejz.viv.3jw.v25.q8b.xks.8ue.kv8.d9b.hz9.3.zh1.xtz.1apf.tws.nvb.iqr.19mp.qpx.1atm.19qz.6vz.2.1a22.1e4k.11ia.sa.q40.fut.wgo.19vy.wuq.1a2c.t2d.kgk.16j0.88x.zsf.1cxk.2.nyc.3p.1tb.16oj.6uz.5i.1ad2.id0.e8h.tlo.1cnn.fbo.1dtm.j4r.dr1.9ni.126y.in6.gxa.cqa.ebb.3jx.dhy.19zh.aj9.4yk.1eb7.zw8.y3n.1ekf.ohe.cic.13oz.qu5.3bj.85k.lpg.1azd.mxu.i1m.un1.3.1562.18pu.9o2.byy.15uh.jky.14dv.11yn.17z9.165y.1e4l.sed.146o.h9m.k8d.10ri.13ub.p.1ce3.13ve.wek.t1t.0.1.4.1du0.bpt.q8x.14qa.1dxa.b.0.1.1ekf.9ac.yw8.1.e5v.haa.1.7dy.1.1.18u2.y9h.ccf.o49.q01.18fh.v6u.o8e.woc.1dd.p3l.61g.11l.2.pbe.1ehh.6ji.12ia.5p2.rl0.lmw.b6g.1.5pv.1ekd.18w8.wji.2.yel.vc1.kef.12zv.1e73.sxj.ybw.aiz.k5i.90z.bex.b8v.yxx.0.0.13ri.1ux.1890.10kc.qex.16yw.18kf.wos.kz7.21p.14gq.oaa.iqq.1aw8.mq.ey7.tw.wk8.1cm.1eh8.171o.13q4.qrp.1cvd.td.wdx.7w5.ihg.ja6.18lf.0.wqh.aux.uoo.d4u.5xw.12qk.5j6.vh4.tq1.sbz.120b.c5d.hfh.15ax.1ekf.18nv.1.1dcx.114f.315.1eke.j9m.16rr.r0c.1aqn.3.1eec.1dxx.jpj.6vm.yfq.ohu.19ws.7oy.dfn.2.sic.3gi.qqx.6zq.tv9.r74.nhw.pdg.13k6.19hm.zvz.upo.758.3w.di.vkq.zh3.ffz.iue.lxc.g2y.1170.19hh.11en.7ys.2.aw4.1d7a.130j.jvi.14c1.3y.3.q5u.n34.9et.5ni.1ej2.1h6.19a8.ykb.zc5.114g.1dss.96.7t6.17ic.145b.j5q.gp4.5s4.ffv.1cnr.3s4.tkv.16tj.45p.gmg.jwu.16p1.1kd.w11.js4.pw0.8cg.84v.wbh.bn0.8zr.8jg.v3p.xxl.re5.3u2.1ekc.6a1.aaj.pdr.s1t.dvv.13np.16er.uyz.y9r.19ki.1bxc.l0f.1cfh.2.0.148k.ymg.14k0.14hv.15y0.30u.rb9.3bk.u2w.1.ffy.la1.10lq.1d2j.1cm3.18cy.1db3.0.0.0.1.1axn.1.0.ftb.6jz.vqq.0.g.d8y.12k7.szq.10j6.1ad.2.18gr.wc1.120w.12ns.mu.m2b.odc.15s2.2.9.dbt.46n.134g.124g.1blx.yp7.1aai.wkm.krc.dzu.12bi.tvb.q7y.uww.wdh.1dtj.uou.1p6.7wh.28r.oi1.118e.1aap.13an.z0m.8ej.18eb.1ejt.lhg.gvs.4j8.1kj.1ejl.oaw.b1q.hv8.sn5.eh0.93c.111b.8zu.kt9.fwn.ge8.jfq.qgl.1mg.1d5s.am3.9eo.rl3.6qt.9fe.fu7.1080.gm4.168v.1ehk.1egr.1b4z.kve.0.4s9.b42.1d5b.2.ukl.de2.bu0.ki3.6ig.jf9.1eii.1eke.2.jqa.4vm.1e8i.6jd.uqn.1203.14s.pam.vp3.xbe.16f0.11ai.1178.u9z.h2e.dbd.9yv.16la.1ej3.1efj.1w5.d1c.7qq.1e7s.0.e0s.ixw.rv7.0.45o.1345.1bh3.1bmp.64t.pgk.1zj.cdo.6h0.6p4.1cvl.107x.nt.lzo.qaz.58l.4fh.1d9y.5dv.nh1.143b.53d.y7s.nk3.15l7.m2.12wb.1tn.156h.r6o.3q3.764.1bi2.13ni.iha.qkh.1eb1.hpd.1476.dpo.9a.apj.18mi.p0c.174z.ytr.117i.qf4.1ehn.1780.19jk.fyg.abm.15p1.m8w.cdq.zg9.pg.fa0.vqj.1e73.i2h.pwf.zfl.17l.0.fmy.xph.1aw9.mnp.17zq.0.0.0.1.0.1.1.1.1.0.0.1.0.0.0.1.2.0.1.0.1.5.2.5.1.0.0.5.1.3.3.1.1.2.5.1.1.1.0.1.0.1.0.0.0.1.0.1"
				),
				reason:
					"two matches of B1, keyed by Box, on one Box, `{ Box: v0, Bool: [-2147483648, 2147483647), tick0: -9007199254740993 }` beside `{ Box: v0, tick0: v1 }` at `v1 = 0`, taken 3 by Bool, tick0 and Box descending: the matches fold by B1's key into one read of b_1 conditioned `tick_0 = -9007199254740993 AND tick_0 = 0`, a class of two unequal constants, beneath the take's derived table, which PostgreSQL plans as a Result of a false one-time filter and no scan, where the binding carried INDEX_SCAN of b_1's B-tree of (bool, tick_0, box), matched, failed, and B_1 scanned 0 times, with every table skewed, never vacuumed, counted empty, analyzed and large: the statement's top level reads only that derived table, and the fold of a top level its conditions prove empty held its entries to stored tables; a derived table PostgreSQL plans every level of beneath its reader now folds with it (sql/bind.ts plannedBeneath)",
				since: "2026-12-07"
			},
			{
				token: ReplayToken(
					"test/pg/physical/serving.test.ts#everyRequestAGeneratedWorkloadPlansIsServedAndEveryIndexItCreatesIsNeeded:-:0.4.1.2.1.2.1.2.1.2.1.2.0.0.1.1.1.1.1.0.0.1.0.1.0.1.2.1.0.1.0.1.1.0.1.2.1.0.1.0.1.0.1.0.1.0.0.1.2.0.0.0.0.0.1.0.0.4.0.1.4.2.a.g.m1l.10q2.2.1e1j.3.16dd.emv.s4x.ols.9i5.1qu.1d9m.12ao.16j5.83o.5.9e1.15p3.1e1n.j0s.15ck.1cf4.1b90.ta3.11tg.xel.3ah.17jt.1dx7.t3n.1ccb.juc.f9t.133.wky.c8.czt.49o.w8n.vou.798.oc2.143o.5wj.fdl.ei3.183k.d34.f3o.3eh.t3d.2s2.1ecb.7n7.10qz.0.pm9.19px.8zt.1ekf.10k9.13g5.1bxn.znx.9oa.10nf.14f0.1agn.192z.1afv.wqk.1.116p.fr1.m4b.x6s.12pq.1ach.opg.d4.6j1.18sn.mpo.oa4.r20.wsm.1a2h.4.l9.dbs.az0.sz7.a6q.w65.12yj.q4.dd.16te.4r9.g3u.4oe.4.16h1.ah0.1c97.ibr.zyu.17ee.hr.xjx.1811.wpw.bre.jph.148s.14gw.n06.ruf.hlu.1d4b.pdy.za9.hni.8ud.hd2.66n.1240.1ejq.cao.1ag9.pfn.ux3.1ekd.6ft.ngu.dhb.won.f5l.172j.5pn.7xj.uwo.1e89.kz7.f0g.1db0.1a69.j6t.1jt.18s3.s5y.aox.1cr.uut.jww.vyr.oq6.6.3.2.4.19qd.lsh.422.1chq.3.3.17ww.5hf.cox.71z.1661.m9q.ikm.s5m.14co.1i1.fik.l8o.cis.16ya.kg4.1eid.aop.15q2.1.hfj.wlx.w6c.o1y.1dhy.jf1.1blk.1awp.zv1.140e.198e.vb4.1ekc.1eft.j9o.gxo.1dbh.b9m.ok4.1by1.15ua.1b4i.r97.faa.d2y.i2u.bph.2rv.b3j.gdk.19m1.129g.h6.17m0.1pd.1542.0.1.1ejs.j01.1e76.bwd.trx.xhq.12vo.1.8md.0.2.z5r.1ej2.70g.qv0.0.1.yxk.1bnw.0.0.jf2.dyk.jcq.2.m9u.plc.tqk.1ekd.1b7x.1cuf.pio.cl1.2.w83.1ekf.wk3.145s.ci4.fmu.inq.15k4.1.ode.6bo.174p.18ox.n0g.74u.g3r.f2q.yhu.qq5.goa.198h.kpz.5.j.1dvb.e9y.1890.g6i.z4v.hxl.xqc.1cmz.liy.rmv.65k.tnk.ohx.16xs.1ekf.w66.0.x91.5hu.57f.2.39l.or.768.psk.12z9.1eka.t6i.5p2.2.wg7.1655.16qw.tzx.11pb.18op.qkj.ae9.1bnf.s84.1tr.cy4.1ls.ph3.4h.6ah.xic.15hm.1a8s.58.uxl.1aza.12tz.eth.2.1ekf.zly.x9g.46k.vzs.19tt.d13.g5w.1ef2.cr4.4n.17pa.1bkq.iaf.z30.14pl.u8o.1qw.20.av4.ocp.pbn.19u1.116.16wy.1l.5as.fs7.eej.164u.ajv.1.wfd.bc.11jb.4bi.1.c9f.1c4c.1bo7.8u7.mrx.2lf.1.176a.yfb.1293.ldk.bhs.5vp.uwm.82q.1acs.4hl.jxd.npd.ct1.1uu.18fv.578.6b7.ppb.uud.dnp.1b9w.14l7.cjy.16c8.0.1.sf7.12ab.2uv.dcg.kmu.w7t.u03.1.ikv.0.2.1b7f.mym.1ejr.eb.0.1.v06.1c4n.1.rpj.0.1.ygp.14.19zg.5rs.sbe.2.wsj.10ey.lbs.1eke.11db.1wg.k4p.13yy.9pt.1ekb.lki.lpp.hwe.1ekf.yyj.1ejo.nx.4d.4zb.1bii.utf.qm6.3mf.3.vhx.xfa.1djj.1eke.cse.14jh.1d8c.ime.ymb.1.nzx.16lx.l1q.16he.1.pmf.130b.cmp.kpr.174d.z1o.e5l.12wl.2kj.13n1.v8p.wso.0.sz4.cpk.nlk.71l.fmj.9w0.1dx9.1a2x.uxk.17mu.9go.1aoy.sc9.130k.1it.17qe.uiw.1pr.2.jrk.pfp.1do2.6nj.10yn.38.149x.1ek9.13km.qlb.nt5.d3v.165w.2.hgz.4c2.bue.kh8.15a0.14tt.aa.gh4.2.12bi.s76.yyz.1ekf.1890.jaf.125f.pxl.u6s.n4a.al1.1egf.lhe.1a5n.lsc.znx.deo.1.g1a.9is.r.svg.wfp.q8n.zpx.1ctj.g8i.zo8.i1c.pii.1ea5.122.hvu.9as.qp1.15xp.enk.sxi.15qq.x86.28c.1e71.ur.ppg.1a8e.18vx.uxy.vfr.u8d.0.1.1cg6.fsg.bql.ubr.p6k.qjm.1eg0.1.12jd.1.1.m5l.h2h.v49.1.3jv.gxa.0.0.xah.11fv.wpu.0.414.5oc.lz6.17r2.6e4.8ep.2.149n.zry.lhu.1c57.q6p.a2b.1dgq.1cvi.2.2.14zf.no7.su.1eh5.1ejp.z5p.15gg.15qk.b1a.kd4.1i.1dvb.13ks.5ey.mpi.po.ol5.nxa.17i1.1ek7.l66.vzd.1ejc.127a.1eg5.17jt.436.evd.10kv.c7o.k2q.lco.14eq.lfe.1ekc.tpn.fg9.gbp.ek9.116j.twi.xlc.12vv.14jc.9zv.nsi.1br3.wvt.9b9.evh.95n.f7x.n07.rye.sf9.u7.9dk.8h4.9id.fue.6wk.2.rrk.2f2.rav.282.a3l.6xf.enh.2f.193e.sa1.18p.21p.z4r.0.3ti.ghn.1380.mye.6ps.1c47.2.ntd.w2t.15t9.15rq.78f.l07.bo8.2zb.c7.1cqh.f2q.oed.i33.6ku.lm3.1e2r.6h9.1586.kea.0.1ekf.1323.1744.14qq.1bh.2.8gj.16nd.ztw.185s.112d.kx.11kt.1wv.1eke.kje.gsz.bug.15in.11ei.20d.etl.hcg.1bzm.13nc.haa.ujj.mwz.l81.1ekd.6m.mo.txs.10m5.ur.p28.817.s9z.hcy.1ek6.18uh.15en.16ab.f.1c93.1e4a.1ek8.1eef.jhv.ei.cyq.14sv.2g1.1c4n.1ei9.bz.12c5.1cge.ubn.m1n.1aqi.qbs.ccr.g4v.l3y.j5k.c7d.wg7.1.13vo.lal.yxy.1c23.15sw.0.1.2.0.1.152u.puy.0.1.1dd2.1ea.1.rkw.0.1.hrw.yts.1ea7.n63.d3v.0.1c82.mwu.1eec.3.ys2.1ek2.vn7.1cwr.zjx.10m8.0.1ed8.1ab.2.m1.hrr.1ekf.rdc.1bu3.bj2.3bl.8ny.1.18po.axy.1aqq.10ib.2wu.1cz7.c4p.t0g.7pr.a.cva.9.dyg.t7y.13jd.mph.amv.8sg.qw3.1ej6.xdb.fi.u2q.e62.ibw.18vp.154q.4b6.1ejt.3xo.1oz.1.bie.zi.bri.8np.b0c.hx2.14h2.1e61.0.mx5.35.wmc.16w.hat.su4.2.ycn.1ady.lmq.13lr.176k.1ayy.jon.pxd.1612.13tu.em4.2e.1ei4.cql.mt6.g5s.aez.12x1.zy.z3r.14mb.w8f.vhe.153v.1.13yt.lhs.ljz.966.12q5.fsf.q5f.1eeg.56r.zuc.12yy.14mm.166d.1ect.wai.qb0.14do.2.31w.pfs.59a.14q1.2.eau.16cc.dmj.1a1j.10nq.s.4ik.fx4.18pw.12fo.pa3.11f9.6t6.16yn.6v5.bkq.m.3.1dmu.3jy.jxu.2h4.zoh.15dm.4.7mp.gpa.a3j.80y.1n.0.txa.isb.1ada.dy6.1bn4.wfp.1cum.r.4yg.625.k1w.11f.6ja.w06.1eke.11x2.4ru.43i.q9u.12n5.zh5.jjl.zat.1ekc.7ex.s3j.11ia.17zr.rwj.1rx.1ekd.0.1.3.1ecl.ose.2.oa2.zhp.5w7.1.enm.0.2.a2p.1g8.6h5.s.0.1.8nj.16c5.1.1ca0.0.1.8my.154r.19pa.10us.eyu.1.44y.1dhn.2b7.lad.vg6.frf.130l.p13.41w.ckv.xh2.17lp.10a.3.1c0e.d6k.kni.997.14nk.on7.kks.1dly.lkz.2.178f.101e.jib.wcd.cnv.lzy.lzt.j1a.2.1edk.e5a.15gm.1095.1cet.6u1.3da.16ub.9lq.1ek7.p7k.h9p.ou0.1ef9.15cc.2v1.1bst.18zn.9vx.er3.huk.1d1e.319.104s.yqp.1za.ra0.oej.xly.mu4.17yn.gv2.pq7.115h.11f.12q3.u87.4pp.l7b.88w.5nn.14db.yqy.8xl.ra.1aq0.1a26.c2z.1dgw.15gf.1ba7.2r0.14fr.1eib.qud.bm2.18an.eub.q2a.f2.1dei.p07.2.c3t.lnj.rsd.fp7.uvn.xep.1d4a.m7u.1e6k.12f.1.j3b.d7d.1.vx4.1wo.1d5n.15jo.vrx.qv5.2jf.2.1303.v0k.1d7t.psk.hfw.i8.19og.bry.3o8.18.1ekf.339.14ij.18c6.58.879.1ie.1.19x.fns.1a7w.lst.4gg.s7f.18nl.9va.eeh.121u.14mx.77i.1c6z.1eke.1co.3yr.lhk.xz8.8h8.io5.jrv.fd2.1ekc.cje.16te.bgz.bm.qdw.z0u.jzw.82l.0.0.0.1.kl7.1375.1184.1.4z.7gu.0.1.s9s.ebs.3vt.xm0.1b62.gqy.17ko.131f.xwh.97o.13hg.lor.18fd.3.1by0.694.8sh.9it.1c0r.afu.4kc.1ehm.12jw.1.3p6.17ro.izi.186r.2.158.9no.8fx.1e6s.2g.1299.18mq.7fq.qhb.ce5.1eh7.kq5.ioa.irg.d51.dwi.ulm.1dzs.d7m.1ces.qmv.v0d.13s7.ikf.rv4.18y7.8vf.wsk.13qy.orr.1bgf.1e6b.766.lbd.h58.1eg7.4kg.bqp.20y.1933.igm.15du.18u.lwg.nce.12c5.f7u.nyc.18tx.gd3.juc.11x8.uzm.k29.5vd.n6q.eb9.1aaw.1dx.wn5.120o.8kl.0.nh1.2vm.gum.0.xy.5hd.1cua.v75.h0d.1m.1.97l.1b84.xlz.1bza.1444.89m.150e.q.1nu.dbv.ena.1bte.x20.2.r46.1bag.13l5.dkq.1ekf.r9v.dgx.bkg.6g.lpm.75s.1e1s.fto.1666.4zy.174m.1arv.3ft.8nh.nbz.3mv.1ek3.jd.2t0.1arc.nfu.1djs.309.1ej3.li.nj5.ntk.gt0.n81.5i.1aif.1e5l.ggn.fvr.yy6.1a00.vdk.196p.0.nxr.rnj.3wv.1bz.6fa.12nx.1865.o4h.nv5.2.f3m.o1l.2mn.hew.y6l.a2a.52x.y2j.2.16v9.gaf.12za.3g.73x.v8f.dai.k5o.1dz6.a2v.0.0.1.634.1crk.nqc.0.1.11kb.0.2.5et.q5q.a1v.sdx.14h0.jqv.a2n.4ra.r8z.aqk.1.497.i4n.111f.1bfw.1uk.cxo.qfc.kl7.14.19a4.15vm.1an5.17fu.3.1dz2.fxi.icz.120o.14h2.owh.hvu.105z.15v1.2.8jk.67.ow7.1aek.1b00.9na.wom.3oc.2.139v.1a3n.335.60j.1bgg.1cm9.15o3.7dn.1.eg9.10i7.omb.4eg.x11.esb.1dp5.ffc.9sl.21f.js1.1bj3.1g.kau.11ox.1ekb.h9m.vj8.g5g.158q.14ru.3iz.mfl.iw7.1ajz.46o.akv.160h.lyl.tca.d9m.7.hk6.m92.sln.18am.1dzu.4uv.r8m.8kd.pqk.1crr.4ch.1180.jer.bw7.ess.1yy.szy.lc8.14no.16fp.5p5.2.zax.n4g.1e55.17ky.1bvb.6v1.uru.mvf.n6a.oq3.p5t.dnn.h1t.2.rz0.1km.nm2.58e.176z.hi8.1p.mpb.2.1ekf.re4.13jq.1d7d.yyg.17t8.18jk.g2i.fg6.1axy.1668.3do.15c7.1acj.ipc.51t.1ef2.3.1e78.pdo.t9u.1ei5.rfc.qxm.1ekd.9qm.sjp.pzw.15nc.ij6.16h8.fsy.a4o.157o.9k9.1bm.nt5.akc.bj.1ekd.6v.1ly.xhy.rjh.4zs.uzk.3gh.hm6.1039.12cm.p2t.4w.zv.d6c.53b.vf2.15vh.1ekb.eqe.u48.3.2th.jwo.qpi.58u.188b.tmx.4o1.1b55.rq4.181b.1c9f.chf.ejo.g3d.17lc.51u.143x.1e7p.5o7.kqx.1e0z.11qh.8xv.syc.sfs.oot.1ekf.nid.1cru.18z0.18st.jtq.50a.1ekb.lyk.ay.13oe.q60.8yp.7e7.q49.nyw.1eke.1auv.r70.1016.p59.1cwj.17pn.lnb.0.1.xxq.xol.1bh.1eip.18qc.12gs.10z5.1.o8w.0.1.nje.13fk.0.0.1.14oj.1.0.a21.wyr.rb.0.27f.gue.nlk.386.acv.7dy.1.jo8.eud.64a.ekl.1.0.dx9.13da.111e.0.191p.x2i.e6o.1ekf.ddw.pey.1.j9b.pfq.177g.5ei.5ke.gui.17rj.q8r.sld.owe.3t8.5rg.8.em3.a13.veq.1si.1auh.9cv.0.w5x.3.gp.0.2yo.msb.nrp.1675.6td.t1m.1.7s.bt4.ch.yvk.936.lk8.1ayk.12vq.301.18ps.soj.5s3.afx.jrc.3gf.19e5.91i.pim.z4w.qxj.1d93.1.yuw.n1s.rjj.1dx0.1b0x.rav.hvm.19l.79l.16mb.11yh.6m7.1bfc.eia.b5.vj5.ou5.ksd.22j.sfc.1avk.bhb.omy.1eke.1d0r.36a.10m2.op5.gb9.her.v9d.0.0.0.0.0.0.0.143p.174y.fib.0.n65.sm5.bd.ci0.w84.f9l.1.sp2.k0t.gh7.h4y.1.1eas.1k7.ize.k74.h82.3f.6f1.eze.0.0.1.2.0.2.15ik.189z.qag.k6q.0.0.0.0.t1o.fze.60t.0.5t9.1.4tk.9s8.692.0.1.1agt.sz.0.1dt9.1.s.l4l.18k8.1eg0.1.1ekd.k.g.ig7.au4.v8k.p7r.4xq.197e.3b5.19je.2.7ba.1bmj.zrw.y0q.r6z.prw.13zz.va2.0.0.15hf.16s2.0.0.0.pnm.phy.ytl.0.44l.1.8.1d9x.1cd9.579.1.1ef3.8fx.7ij.15bo.p62.16x9.bjn.11pq.1ek8.m4d.1aet.1ash.13gc.19qx.26n.0.1bp8.4ta.jgs.0.0.dmo.6r.19ra.0.16zc.jv3.esw.1t5.1c5l.496.h6h.k49.1ara.jy2.idk.11j4.h1h.g8s.gni.3zi.14fk.1bnm.1741.1002.xne.g43.igb.k9t.1egh.5xy.xq6.1989.1ahk.c46.asx.11de.zig.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1.1.1.0.0.1.0.0.1.0.3.3.0.4.0.0.1.0.0.0.1.0.0.0.0.0.0.1.1.0.0.0.1.0.2.1.1.1.0.1.0.0.1.0.1.0.2.0.1.0.0.3.0.0.0.0.0.5.3.0.0.3.5.2.0.0.0.0.1.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"Task_2_Note read at `halfvec_negative_inner_product IN (0, 0)` beside `halfvec_negative_inner_product <> $8` and a NOT EXISTS of OrderedSetTransitionMulti, its tick0 and fixed0 fixed and its RecordImageLt between two parameters, through its B-tree of (halfvec_negative_inner_product, tick_0, …): PostgreSQL bound the membership as the Index Scan's condition `= ANY ('{0,0}')` and read the `<>` in its filter, the bound column read again at each entry the index found, each at $8 read and discarded (Law 2, the served read read1, with every table skewed, never vacuumed, counted empty, analyzed and large; drawn on the property's rotating stream, red at edf5944c). A `<>` of a bound column at a value its level fixes is a point the binding gates: each item it reads the column at is restated `CASE WHEN <item> <> <point> THEN <item> ELSE NULLIF(<item>, <item>) END`, an array's elements those its unnest delivers where the `<>` holds, so the index condition reaches no row at the point and the `<>`, a fact of every row it reaches, is stated nowhere (sql/bind.ts gates, gatedBinding, excluding)",
				since: "2026-12-07"
			},
			{
				token: ReplayToken(
					"test/pg/physical/serving.test.ts#everyRequestAGeneratedWorkloadPlansIsServedAndEveryIndexItCreatesIsNeeded:-:0.4.1.0.1.0.1.0.1.0.1.0.0.0.1.0.1.0.1.0.0.1.0.1.0.1.0.1.0.1.0.1.0.0.1.2.1.0.1.0.1.0.1.0.1.0.0.1.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.b8k.0.0.0.2.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.pa8.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.1.0.0.0"
				),
				reason:
					"Rel0x0 read at its own `Bool = fixed0`, `r.match(Rel0x0, { Bool: v6, …, fixed0: v6 })`, beside a match of q0 bound at v6 and a NOT EXISTS of it, `r.not(q0.bind({ p0_0: v6, p0_1: v6 }), { Bool: v7 })`, q0 reading Rel0x0 at its Bool, the parameter: the engine created no index for the equality and advised SEQ_SCAN, and the Seq Scan of rel_0_x_0 read its 187 pages, past the 4 of a keyed read by its own conditions, with every table skewed, never vacuumed, counted empty, analyzed and large (a shrink of the kept case of Task_2_Note's gated membership, red at edf5944c, which left that case for this one; RangeRecv's `DsimpleInit = fixed0` beside a NOT EXISTS of MultirangeIntersect at its fixed0 read alike). The classes of a level's equalities read every depth of its conditions (sql/bind.ts walkedEqualities), its sub-links' too: the NOT EXISTS's correlation at v6 held the Bool of q0's Rel0x0, a column of the sub-link's level, in Bool's class, a value, so derivedEquality refused `bool = fixed_0` as the read's predicate. PostgreSQL plans a NOT EXISTS as an anti join, whose clauses reading its left side are an outer join's and join none of its classes (initsplan.c), or as a SubPlan, and an EXISTS the binder writes behind a fence subselect.c convert_EXISTS_sublink_to_join refuses, a SubPlan too, so it proves the partial index by the equality as stated: a level's equalities are its own level's (visitLevelExpr)",
				since: "2026-12-07"
			},
			{
				token: ReplayToken(
					"test/pg/physical/serving.test.ts#everyRequestAGeneratedWorkloadPlansIsServedAndEveryIndexItCreatesIsNeeded:-:0.4.1.0.1.0.1.0.1.0.1.0.1.0.1.0.0.1.0.1.2.1.0.1.2.1.2.1.0.1.0.1.0.1.2.1.0.1.0.0.1.0.1.0.1.0.1.0.1.0.1.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.4.0.0.0.0.0.0.0.0.pa8.0.0.0.0.0.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.1.pa8.0.2.0.0.0.0.0.a44.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"Rel0x0 read at `r.between(v14, 0, 0)` beside `r.or([r.eq(v14, 0), r.eq(v15, 0)])`, v14 its field0 and v15 its field1: the read REL_0_X_0's field_0, bound by its Index Scan of __rel_0_x_0_ix_bool_field_0, was read again in its filter, the disjunction, at each row the index found, with every table skewed, never vacuumed, counted empty, analyzed and large (Law 2). A BETWEEN of one bound twice is a range of one point, which bound field_0 as a range and left the disjunction open; it is the point's equality, `field_0 = 0` (sql/build.ts between, atPoints), which binds field_0 at 0, and PostgreSQL 19 reads the read with that equality its index condition and no filter of field_0",
				since: "2026-12-07"
			},
			{
				token: ReplayToken(
					"test/pg/physical/serving.test.ts#everyRequestAGeneratedWorkloadPlansIsServedAndEveryIndexItCreatesIsNeeded:-:0.4.1.0.1.0.1.0.1.0.1.0.0.1.0.1.2.0.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.0.0.0.0.1.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.pa8.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.pa8.0.0.0.0.0.8ff.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"Rel0x0 read before a range of rel0_0, `r.allen(v5, 1, v9)` beside `r.not(Rel0x0, { Bool: v4, range40: v9 })`: Allen's before compiled to `range_40 << c AND NOT range_40 -|- c`, and PostgreSQL 19 read the read REL_0_X_0 by its GiST index of range_40 with `range_40 << c` its index condition and `NOT (range_40 -|- c)` its filter, with every table skewed, never vacuumed, counted empty, analyzed and large. The filter restates no binding: `-|-` has no negator (pg_operator), so negate_clause leaves the NOT, which match_clause_to_indexcol takes for no index (indxpath.c). Law 2 read every filter conjunct as one an index could hold; it reads a bound column in the filter only in a conjunct PostgreSQL's own cases could take as an index qual (test/support/advice.ts indexable). Before's entry is now its cover by key arms, `upper(range_40) < lower(c)` (allen/table.generated.ts), a seek of the B-tree of upper(range_40), whose read holds no NOT",
				since: "2026-12-07"
			},
			{
				token: ReplayToken(
					"test/pg/physical/serving.test.ts#everyRequestAGeneratedWorkloadPlansIsServedAndEveryIndexItCreatesIsNeeded:-:0.2.1.0.1.0.1.0.0.0.1.0.1.0.1.0.1.0.1.0.1.0.1.2.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.2.0.0.1.2.1.2.1.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.0.0.0.0.1.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.pa8.0.2.0.0.0.0.0.iyo.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"Rel0x0 read at `r.or([r.eq(v0, 0), r.eq(v3, 0d)])`, v0 its Bool, its key, and v3 its fixed0, beside a second match of Rel0x0: no one index serves the OR, so the binding read Rel0x0 whole and asked no index, and its Seq Scan of rel_0_x_0 read 128 pages, past the 6 of a keyed read by its own conditions, with every table skewed, never vacuumed, counted empty, analyzed and large (lane S-PLAN's case, on the property's rotating stream at seed 0x1d34fb9c, red at main 6af00bd5). An OR each of whose arms one index holds whole, the arm's every conjunct a condition of it (sql/bind.ts wholly), is a read of its arms (Binder #armed): the UNION ALL of an index scan of each arm, each later arm beside the arms before it excluded, `(arm) IS NOT TRUE` its filter, so a row the OR admits is read once; each scan is pinned to its arm's index by construction, its advice INDEX_SCAN naming it, and its requests ask each arm's index, the one decider of an arm's access driving the index the engine creates for it (sql/plan.ts scanIndexes). An Append reads its arms in turn, so a take's first rows read the first arms alone; read through, a later arm reads and discards the rows of the arms before it that its index condition matches, the work the sum of the arms' matches, at most k times the read's rows for k arms, which the page law's arm keying holds (test/pg/physical/page-law.ts excludesEarlierArms)",
				since: "2026-12-07"
			},
			{
				token: ReplayToken(
					"test/pg/physical/serving.test.ts#everyRequestAGeneratedWorkloadPlansIsServedAndEveryIndexItCreatesIsNeeded:-:0.2.1.0.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.2.1.2.1.0.1.2.1.0.1.0.1.0.1.0.1.0.1.0.1.2.1.0.1.0.1.0.0.1.2.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.guu.0.0.0.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0"
				),
				reason:
					"Rel0x0 keyed by Bool alone and read whole, its attachment the count of Rel0x0 at its parent's Bool: the chain ranked the step a prefix of length 0, a code's column a constant that starts no prefix (cte-policy boundOf), so the attachment read its child whole (attachmentRead `whole`), a Hash Join of Rel0x0 by `bool` its parents bind, refused by Law 2 with every table skewed, never vacuumed, counted empty, analyzed and large (G-SERVE's fuzz at c43e1e40). A key held wholly is one row whatever its columns' types (cte-policy KeyHold `whole`), so the child is read per parent at its key, an index condition on Bool",
				since: "2026-12-08"
			},
			{
				token: ReplayToken(
					"test/pg/physical/serving.test.ts#everyRequestAGeneratedWorkloadPlansIsServedAndEveryIndexItCreatesIsNeeded:-:0.4.1.2.0.0.1.1.1.0.0.1.0.1.2.1.1.1.0.1.1.1.1.1.1.1.0.0.1.2.1.1.1.2.1.2.1.1.1.2.1.0.1.0.1.1.1.0.1.1.0.0.0.1.0.0.1.0.2.0.0.0.2.14.ey.1ejh.1bi0.2.1d73.1.t3o.10zr.6oi.18g.5.1bhv.1ejt.vgl.16fk.19if.19aa.700.6pb.17z1.vqu.11ds.q30.y1l.vq0.3w4.tev.1bby.zpt.rf4.3tn.17ye.19tv.1do9.928.bs3.yrp.yfh.umu.hej.14a3.gtz.13l3.y46.in8.2kj.89b.11l5.ena.13dk.0.hl7.1bg3.mah.905.qt8.v.x9q.1cht.acx.18fe.3qb.140t.17xf.g6q.98n.ybt.osa.inn.ynx.54y.sxx.8z3.dp0.3ej.1ej3.1363.ane.ag8.19vl.17jf.6k5.1.k12.0.y7j.mfz.1.12cp.o93.9f0.13ln.1ft.15dv.lck.8.ari.ndn.b1a.165v.1dmt.rhk.2.2.1eke.egh.cjx.1.r1z.1bc1.7z6.ak2.17el.jua.4iz.3l.g0q.bov.lj2.17ho.4m5.1892.122h.m47.ajb.psl.bee.c2b.138a.u9k.11wb.1eke.1480.e4b.s3n.1cdr.wlo.1699.8ue.w1p.a.ft9.1ekf.eq1.ilq.qfa.w45.5g.6.vbe.rrk.mic.1eke.17r1.1arz.126m.j8g.in7.nbj.13fz.1dj9.y40.120c.pc0.1a6v.7kz.1.18w1.1291.15j4.1cdp.d47.1.2s.kd3.r19.p0z.nkd.2f1.ftr.0.0.1.5hx.11yq.1.nl9.1.1.88q.ifu.gmx.bcg.z1p.pbg.c1d.adh.b34.uci.lab.nr3.uok.1.2.199u.yvi.p29.uo0.tw3.8yr.2.hzp.b1c.y3u.vaq.f9y.1bm3.7dg.xiy.1.lu4.d46.5go.urg.6r9.109.m9e.gf0.1eio.g8e.iyf.xbz.hc7.96o.jvm.a33.if7.5f2.kl5.tar.1jr.15to.cdj.d2.xnc.j3t.b36.1c39.1drz.bed.3pw.0.wie.1eka.12ly.3.1942.4mw.9qs.e6m.ip.e.18uu.mm3.eon.1.8j.1p6.vr6.1dt3.anu.1eih.ha8.14b5.dn5.8bj.18f5.ohl.18nc.nu9.13ay.tpq.xxz.2kr.dho.154j.3.1v.1d8c.47e.19lm.ru8.ht0.nhy.10i.z12.s8w.7p8.2o.1bi2.3g.1s0.19sx.1dn0.18z5.1du0.3ii.u90.12w1.189v.16sc.16y4.18gs.1asp.e27.dr5.4oh.1c8q.15gh.plv.1cfc.155f.dt7.93j.9ej.15c7.it3.13r7.pzi.16rf.rxa.b71.1.1dqa.bgk.15cu.19mn.2.had.13nj.okk.7nv.19e1.bfp.uvj.17io.1eke.8qb.1ejt.niv.dm7.mtu.145s.4gs.1dxw.18f7.19lm.omt.a9n.11a5.18k1.736.242.h9w.nsq.1eke.rbj.169x.ces.n60.1ekf.18q4.9pe.4eq.1ek8.f66.5j9.6.oqr.10qb.h6w.27.jos.5i.l5w.po3.9ud.x57.8kh.1ek9.2g7.6k.bf.n2j.c5.ik3.72q.s71.rh9.0.1.1xn.t0s.u18.nl2.xfv.1.imp.1b0z.16oy.28m.vpy.1dx1.cd9.1.19nx.0.3.17yp.11ul.q2z.rn0.16bs.1ei5.1.17n5.13qf.927.0.0.0.9ol.18x.14s6.3.2o.4n2.y3v.5th.xjd.5qk.1cp0.1ekf.18sc.2.1169.awu.17cs.kyy.fip.6cy.4b.kn6.1.8qg.4rw.2jc.116f.15xu.amw.11xu.ixw.z4c.f9n.bif.kdn.hen.zml.baz.14ar.cfv.os9.1e72.13s9.b8a.ted.eo0.pbi.t46.36.12ym.u1o.1eke.257.von.1.bys.lvr.1ekf.14qx.vgo.lu.w7q.nu6.0.sdp.oyw.1axg.jra.19np.mit.1.19tk.z2o.12zh.tf3.18ou.17d3.h1z.je8.13mz.9d0.gsr.1bgz.1bkp.1.57y.nwi.89.1d9z.1810.10xl.151u.6z4.6i5.a6f.nps.11y.co7.q9o.27.pst.2ox.1ea2.h5g.599.1blg.i5h.jmm.c76.wdj.sj7.ptx.1dv7.5t.185w.lq2.0.0.0.0.0.0.0.ve8.19wo.19kw.0.ars.f3.ksp.19qd.r2w.3dl.1.1ekf.100n.k4v.1b0c.1.145j.1dd.nj7.neq.xds.oyg.16fe.xzt.bak.18ob.hay.1clh.bas.13i9.psz.1e8q.u6f.awp.6sy.1c0l.83f.pmd.kxr.199f.s08.idn.kv4.u5l.j7b.167m.4w1.0.cga.brc.1d73.0.on2.lkl.0.14a2.1eke.qf8.1.9y4.4ds.9h7.x0.hd3.8py.t67.16qr.4wl.13iv.t90.13ga.16vq.173l.1572.5ki.12y5.zlr.3kz.1ek6.1e4o.3.73z.fvv.pfl.q5s.5kf.nrr.1czv.1ej9.rx.9gg.1eid.ya2.ejf.vfm.wmc.1dl3.lst.otm.474.rwd.kvy.3b0.18nd.62o.jlx.15h9.1ddo.1aev.10tt.dij.15v3.cmo.uc8.1c4l.p2b.18j7.1.2up.cdk.1dju.1d0j.1ee9.26c.ci4.fy.12zm.19il.qfl.1a8f.a5m.1cng.1e7n.16u.193u.7t1.uz2.1ei4.b1.bam.n99.16t8.qoh.3k0.19oi.fem.ncp.htm.1130.htq.bpc.l8v.3xz.u5c.1024.lwg.15zh.f1s.xfv.wee.6hd.3w9.wi0.tj6.1ayp.ro6.1ehg.qf.1eaa.vz2.1edj.1ekf.jgj.v9b.1.3py.1ejc.1pg.13bq.1548.0.0.0.0.0.0.iqi.1l.14pg.0.nnd.15q2.xpy.10pa.iof.1.1.19hr.1ekf.q0l.2.1.1.dq9.a1.1cq3.4hg.i50.z18.mj9.17j3.m5i.d1q.6fj.x2l.1ekf.1eka.1988.15zg.1058.clo.1ekf.rss.1bic.1cqj.43e.uu.1deg.1ek7.1ejz.qrh.ak2.qu.0.av1.1g.3k3.0.60i.xy6.edq.16hc.1b79.4wr.1.kn.1edy.1bva.5y8.u5s.151i.1arr.6az.16h9.1efc.0.jzp.645.1ekf.14g9.2b3.rga.1bby.0.1c5d.0.s42.0.18rr.0.w7g.52i.1eba.11yr.1.hnz.bak.rzi.kxs.gnu.r63.i21.174c.1661.k3j.p9.yy2.s22.sdj.16gs.97l.g.zau.11is.ocq.0.10bz.wwa.rnn.0.scj.orm.yd.vkc.i7y.w4r.gbg.buk.75s.kz1.l.19e2.3.1t7.13uj.nch.6kb.1ddo.2pc.vl.36.tgd.avx.ht8.axz.p9t.8u7.32r.1065.i4d.egj.13vw.l5m.13xb.zeo.18c7.mss.am5.iwa.v.6xz.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.1.0.0.1.0.0.0.0.0"
				),
				reason:
					"read 1's int4 parameter p1_0 compared at `>=` with its own v5, NumericExp, beside an import of read 0, whose own v5 a match bound to HalfvecNe's float8 Bool: each read minted its variables from 0, so the page law's homes (page-law.ts homesOf), one map by id across a read and the queries it imports, took read 0's Bool for p1_0's home and ran the read at a float8's stored value, which p1_0's codec refused (integerType). A variable's id is now its case's, one serial for every read (generate.ts ReadScope), so an id names one variable across a read and its imports",
				since: "2026-12-08"
			},
			{
				token: ReplayToken(
					"test/pg/physical/serving.test.ts#everyRequestAGeneratedWorkloadPlansIsServedAndEveryIndexItCreatesIsNeeded:-:0.4.1.0.1.0.1.0.0.0.1.0.1.0.1.0.1.2.1.0.1.0.1.0.1.2.0.1.0.1.2.1.2.0.1.0.0.1.0.0.1.0.1.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.0.0.0.0.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.1.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"Rel0x0 read at its key, `Bool = 0`, beside `range40 @> Bool`, a condition of the bound column and range40: the read REL_0_X_0's bool, bound by its Index Scan of __rel_0_x_0_pk, was read again in its filter, `range_40 @> bool` at each row its key found; the binder reads its level's conditions of a column its binding fixes at the value (sql/bind.ts Binder `#fixedLevel`), `range_40 @> 0`, bool read once, by its index condition.",
				since: "2026-12-08"
			},
			{
				token: ReplayToken(
					"test/pg/physical/serving.test.ts#everyRequestAGeneratedWorkloadPlansIsServedAndEveryIndexItCreatesIsNeeded:-:0.4.1.2.0.0.1.2.0.1.2.1.0.1.0.1.1.1.0.1.0.1.2.1.2.1.2.1.1.1.2.1.1.1.2.1.0.1.2.1.0.1.1.1.2.1.2.0.1.1.1.0.0.0.1.0.0.0.0.2.3.0.1.1a.16.2c6.vz7.1.1c1m.2.1k0.lfk.18o8.sxo.a8u.16rl.kba.0.1.1.dkm.5dn.fpf.112o.wl6.r42.fy5.101b.eo2.1ede.n8z.1dlg.10uv.lcx.vwt.c.rpk.lhx.1ek6.3y.n85.kay.yc5.90a.dm.4az.ai7.wel.iva.se1.tft.0.1.zoe.rfo.wgw.hsp.16uq.r5j.3zq.0.0.0.1.1adk.0.2.1cwx.11hv.gg3.17xr.17fk.r6u.18fu.28m.10yo.6p.0.1eka.kzv.ltl.0.1cj4.41g.kzd.1bvr.p3u.rwx.1.8v.v2a.16jt.3j3.1.a5g.kqr.15zk.3i8.dxk.1aqg.11eg.5vv.45p.qci.vpv.l.6g7.3x.vki.5k1.cxj.qhx.wvm.5o1.nzt.68o.1b5c.zai.gq4.2.wlh.141c.1a26.1add.zac.2.2y.1e9p.12wb.j65.18o1.215.j2f.r1c.aiw.12v3.n3t.xy1.se1.0.azj.98p.1b5x.lsw.thx.jod.1.hjw.zeh.14ls.7a8.186n.1898.12ug.2v2.86u.9qp.1brs.4x2.qpz.x3g.7a4.1c30.lbr.1do0.7vv.adb.0.1x3.ks2.v3l.0.lit.8g.d61.417.7k5.1d8d.gsn.56.13us.5ei.1aqa.wb1.xvn.h7r.x4c.o6o.7ht.1efq.1ekd.ws5.hlb.dr9.kni.156j.17wf.1ap7.ga.tzx.ov3.rcp.ds4.ukg.rgs.1bh7.n6r.1ekd.12x4.67l.1eke.156y.edd.r5z.frj.60.0.pkn.9jt.u1n.ii9.1ekc.df8.1ekc.h94.1kc.l81.149j.jj.pvj.v52.v0d.5mr.vz3.1cw1.x26.ci9.ck8.cyx.1e9y.17qw.1ekf.1.1.1.0.1.1.1.1.0.0.0.1.0.0.1.0.0.0.1.0.1.0.0.0.0.0.0.0"
				),
				reason:
					"PgWalSummaryContents read three times by its index of range80, tick0 and fixed0, at `tick0 = 1`, beside `tick0 > 1 OR Bool <> 1`: each read's tick_0, bound by its index condition, was read again in its filter's disjunction; read at tick0's value, `1 > 1 OR bool <> 1`, the filter reads bool alone, which PostgreSQL folds to `bool <> 1`, tick_0 read once.",
				since: "2026-12-08"
			},
			{
				token: ReplayToken(
					"test/pg/physical/serving.test.ts#everyRequestAGeneratedWorkloadPlansIsServedAndEveryIndexItCreatesIsNeeded:-:0.4.0.1.0.0.0.1.0.0.1.0.0.1.0.1.2.1.0.1.0.1.2.1.0.0.0.1.0.1.2.1.0.1.0.1.0.1.0.0.1.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.0.0.0.0.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.1.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"Rel0x0 taken one at its key, `Bool = 0`, beside `range40 @> Bool`, two reads of it: ff54's case under a take, whose level is the read's own, so its conditions are read at bool's value as a level's are, `range_40 @> 0` in the take, bool read once by each read's index condition.",
				since: "2026-12-08"
			},
			{
				token: ReplayToken(
					"test/pg/physical/serving.test.ts#everyRequestAGeneratedWorkloadPlansIsServedAndEveryIndexItCreatesIsNeeded:-:0.2.1.1.1.0.1.0.1.2.1.1.1.1.1.2.1.1.1.1.0.0.1.1.0.1.0.0.1.0.1.2.1.2.0.1.0.0.1.0.1.2.1.2.1.0.1.0.1.1.1.2.1.2.0.1.0.0.1.0.1.0.1.0.2.3.3.1.1k.1a.qt8.zxl.2.168g.1.ahj.ga4.y6.gib.1.d0e.dzl.8r.k11.bfb.pf5.5tf.13af.vr.noo.3f9.vm.vxk.8i.g6g.2.4ig.bn8.gxk.15a.xfm.szp.1auf.4.ps6.unj.fzu.iqb.xcx.9n6.bpj.118j.8.55u.q4w.f0y.taf.a8.hge.tzb.leo.s7l.f0d.kfd.1hv.ur7.136o.9u4.bhi.hq1.5zk.1ddx.qe.1c98.vp8.147v.3bw.eut.mlz.8s0.zx1.18am.145p.8oe.6xk.rh3.qg5.ius.f6d.l45.cl1.1ek5.ta3.2q7.4pq.jqo.j2k.1cp3.bev.2uh.1.3.i5i.qwt.jrv.14p4.l1u.g27.3ri.4ah.jq9.7ad.d.38x.33f.qcp.fg3.1dzt.16wi.4qs.73i.uxw.122c.71z.17yw.k6k.1eij.vdg.tpp.duz.1b0h.106i.mtk.cje.f2d.164c.13k0.17rr.12ft.zor.723.k7c.zt9.1l.70.18yt.llb.2uz.15nh.fqj.6vj.8kn.1e44.1cus.1cap.1cdy.u4f.2kc.152z.1eeg.yjj.12qi.7ym.15er.k0s.ob3.1ek9.x0k.rvb.1cdk.pvu.14fw.b9k.12y0.y79.1aqw.9kq.1axz.li.1ec6.tlm.1dy4.akp.19b4.k00.3px.14ed.1.15rf.qj8.16t4.78.ksy.1b4.1.1.1egv.c81.74q.4uc.1auj.1.ry.vgg.151t.jz0.8jk.1tv.2p.1.8b7.0.2.mty.eqk.gfk.qc3.1.sr3.16.103m.1.1egl.1e0o.0.0.1517.r3t.scu.2.63h.e47.3.i8r.fbl.hs.f9m.173l.2.j55.1a4e.f25.yz4.1ae0.15l1.z5i.w9l.1.19gs.14da.eqc.tpf.3jq.qaf.8se.12kt.igl.8iz.zk4.15.b1q.vh7.113v.hvc.71c.3.whu.cdv.v04.1edl.2wy.96f.zgz.9zb.oxc.1ek9.1b1z.rs5.4ht.2.1bmg.ny6.1cyq.lqn.rq5.10h0.19bz.159n.sxa.ppx.bt8.18zp.ko5.2.uwe.jh6.g47.x1x.k2f.d8x.19dz.18fl.1.qre.rh4.f49.m18.yd0.15ji.ixm.dp6.tq.u33.1e.u4u.uy5.eub.opd.14ok.cg7.ezq.ncv.r0k.1.edh.fcv.11nh.vuh.1ekf.uch.1.l4v.eh6.12qe.15fa.sdm.vb9.15ta.64c.mwb.16zl.2.q1v.1dtg.1.66m.1.poo.1d7e.18x2.17on.1bze.fjd.179u.m83.l1x.q4t.100n.do8.twl.3xm.189k.8l7.1dec.s6d.6h2.1d2c.gn5.xjy.v7z.61j.1eh4.75b.yro.z26.c7h.1303.10wd.2.11qm.uqs.ck8.dqv.5uq.ty8.10bo.z3j.1aj9.yi8.0.1.fv4.1.0.1.153a.ika.1.1c8a.0.2.136b.1c8n.y0v.1.14c9.2ji.z4g.5e6.jgt.9tc.0.9g0.89d.owo.0.lxw.vsw.cg8.1eke.10o6.12d5.2.1eg1.4g3.17l3.sn2.n2m.lcr.wkn.o1w.1.18ff.u84.11dv.mzu.o7b.ar9.kpp.152l.map.49h.iho.ksa.e1p.tr.v83.1ekd.ovs.9za.10x3.98p.pum.95n.bbx.185l.ypo.15y9.exq.19n7.1b7q.v3s.k2f.0.1491.vvo.wqj.3.102f.169b.18hj.3.dei.62u.2o.wqr.153w.2.1bcy.12vm.okp.wi1.t72.10s8.y1p.mns.m6z.lz.xd5.ba8.1uu.f2b.94f.11oy.112y.1.1dy5.xt0.tkq.tf3.14v5.18sp.11y0.1bkn.1.1abf.1bfo.nl1.mq7.15.lxn.oi7.1222.joy.ny1.1auc.8b8.xdj.be5.wq0.j82.17g7.dhv.1ekf.ocj.1dgr.eir.2.ccu.11uk.h99.1ta.13s7.nlh.yeo.elt.eow.7vr.1.pol.12ce.10jo.f1b.1926.1efv.11t0.0.1.w.vay.f5h.0.1.13xk.0.1.v1q.y5b.do8.17yj.7a0.2.w2k.5c1.6hm.f60.1ekf.1pe.82.1d3i.0.dqf.11z7.r9w.v43.1d1x.13p4.h5u.opk.1adb.5ix.i2m.idi.dmd.orl.3.14c8.1ctc.7nz.du6.d1q.rl0.i5d.d4q.158h.1.1asw.qel.1a9z.1ekf.1.a58.621.2rt.emi.kzf.ejx.135j.b3e.dwo.1c6e.16h4.j1r.18sd.s.t93.seg.vgg.zt4.1al5.mdw.1b6v.w9o.1cek.nyk.14n5.1jf.19iy.el3.186o.f1d.1dzh.1.ib3.w7q.17k1.zte.19ji.111.16n5.gcz.0.1bhw.uag.i81.9mh.r9b.b5r.2.d3d.v76.vdr.kyx.ujf.atm.219.191c.w0s.1b8q.16nv.nd9.1d72.15v8.5hj.iag.1deh.3.0.z3o.1k3.1c3r.1643.1bz0.12vw.138n.16oi.qbk.v9b.4cn.788.19lu.g75.xad.1acm.u23.co0.14w8.17r.bh5.b6.ibx.uzl.ss5.1cid.1bso.ra9.8qw.1aj2.frs.mkg.1ei1.1bum.h71.wrp.12wq.6ra.16m6.mow.k1a.17b3.iyc.1b5d.9dm.192g.c17.9fa.gip.ux.5dh.1buc.154y.70n.62n.mzo.q8j.101t.hf1.14s8.cxi.hvd.14r.19uc.tao.1dkk.gk4.11a0.w4c.tab.19ju.89v.15hq.1ejz.1dbg.txx.0.15db.vob.1bfo.aev.1ek9.13jl.1bmr.sg.1c6w.1d.2ik.3m5.47l.2cr.s73.0.1.jox.117l.11bj.1154.pzt.p21.1eke.0.0.1.2ma.dy8.1.108l.0.1.1dxd.l6a.5cr.2g9.fe7.1.hya.146d.sio.tiu.687.5sx.ed5.12u6.dl9.mlw.uzt.1ss.yi7.3.6za.nvs.v65.1b1v.8nf.pqs.12sx.ukq.7wq.2.19uj.153v.b4m.19ha.one.lsl.7jl.1ei1.1.11j6.qbc.98.1a41.cv6.18y.1dn2.non.747.17bg.1bte.1693.qqb.6.17fv.18u8.pu8.vxr.13pr.g79.jmw.0.8ul.19n2.8qg.nko.14js.xty.1a3h.yyf.5sm.1.v0n.11vv.11ll.esj.1ab8.wth.koz.2.1.ebt.15a9.1826.gjn.1ekf.g.3xw.1.1953.oly.doo.16t3.wgs.1eew.1c7i.aul.7ta.wx3.dgw.v9w.6n.3.13ob.4sr.2e.1ebs.7i0.115t.3jz.f98.19qp.f8x.bkk.19vl.15a.14vu.115u.11it.15o5.k96.0.oq.7.1827.vxq.9l0.1byr.zci.e.1dqc.0.itr.1av0.11xk.iw7.mk5.9i5.cub.vvk.1eja.y92.1aez.9sc.5br.4t.loz.7bp.sg3.vxn.1du9.16a2.ial.ybe.104m.b9r.mux.jm5.1dm6.13nb.18ud.1e7q.sh6.li4.wy7.gfd.9r9.ecc.vtn.11qg.6q8.1ekf.1ek8.17ta.91a.v8c.vrd.1c4x.zzj.19pm.v9i.ciq.rhh.15uh.2lu.qii.s0r.18.mtl.ia7.e8k.q.5g6.1cfy.1ek3.1e02.0.0.1.k70.1.0.0.0.2.tk5.uk9.x4l.1a3a.1a27.jjf.12ts.10pm.kd8.tas.coz.1497.v69.2g5.v5s.vgm.117.wt4.ptf.d85.byn.16r9.4x6.2.es7.15di.7r5.ztn.lxu.1eds.obe.1e9z.1.aeg.5j5.cai.78k.2.ovj.i8h.hkw.d1c.1bg1.1eie.12vf.ap9.6bv.m.6sp.rsr.1edw.17eb.emk.7r9.1ekf.1cbe.np9.6wi.jn4.vli.uon.s26.3m1.1ekf.1c58.jgm.tsu.1d9c.ue5.jdf.ydi.etg.10oa.gkp.lx.hzi.ds6.zg2.5gq.oxd.pfl.j46.1ei2.amu.12m4.14eb.1hw.n28.p1r.y5b.pau.tkc.wva.ge7.dg8.tm6.goj.3ey.13t9.7oh.0.p5i.2y.7pz.0.12my.ziu.1bb.1ejy.ug6.1awy.1.3cm.1dlj.flx.tqz.pku.176t.1621.93b.3rz.g88.ds5.cdb.jb3.19nf.5nn.1a8w.1ej7.1cvf.1adn.i7s.dio.zzj.giu.t1s.1155.18qn.uyu.3h2.12nq.a.w3s.jmg.gik.q1e.iaa.10gl.bj7.1djo.16bj.mgh.140v.wk9.evx.31i.11vc.18q9.1eat.10pp.5zh.4nc.w9p.kan.c6u.rz5.w38.98y.15l0.xdk.1co4.12ta.yzv.cyd.tit.e0j.n22.u4o.1570.6.14kn.15i.5lx.c6u.kou.esm.116p.40b.1bzz.80q.1ct7.k.0.1.1.1.1.1.0.0.0.1.1.1.0.1.1.0.0.0.0.0.1.0.0.1.2.1.0.0.0.0.1.0.1.0"
				),
				reason:
					"read 0's matches of Btrecordcmp joined at `r.allen(v11, 43, v15)`, mask 43 (before, meets, starts, finishes): its entry was three disjuncts of range operators, `NOT A @> B AND A <@ B AND B &< A`, `NOT A @> B AND A <@ B AND B &> A` and `A << B`, two of which no index holds whole, since no GiST index on A serves B &< A or B &> A, so the binder read A's table whole, its Seq Scan of btrecordcmp_2 171 pages, past the 10 of a keyed read by its own conditions, with every table counted empty (red at 03b03327). The entry is now the mask's cover by key arms (allen/table.generated.ts), `lower(A) = lower(B) AND upper(A) < upper(B)`, `lower(A) > lower(B) AND upper(A) = upper(B)` and `upper(A) <= lower(B)`, each arm held whole by one B-tree of A's endpoints and read through it (sql/bind.ts #armed): the requests on (lower(range_80), upper(range_80)), (upper(range_80), lower(range_80)) and upper(range_80), computed keys each probe states as its expression (serving.ts keyOf)",
				since: "2026-12-08"
			},
			{
				token: ReplayToken(
					"test/pg/physical/serving.test.ts#everyRequestAGeneratedWorkloadPlansIsServedAndEveryIndexItCreatesIsNeeded:-:0.2.1.1.0.1.1.1.0.1.2.1.1.1.2.1.0.0.1.0.1.1.1.2.1.1.1.0.1.2.1.2.1.2.1.0.1.1.1.1.0.1.2.1.2.0.1.1.1.0.0.1.2.0.1.1.0.1.0.0.0.0.1.1.0.0.0.3.1.2.1t.ujl.19x3.2.f5p.1.ajl.8n8.uys.ry7.0.dsr.1.mec.15m6.1.10ba.0.1.2.e84.1wf.t16.4on.1efr.d84.d70.c5.q95.103q.go.dks.qz8.16lb.434.19sn.10j3.kky.1btk.tdg.1czx.971.17cd.107g.800.8e.16h1.15m8.1b5f.3wm.ipk.plg.2.1j3.1bw5.kkl.yrn.1e9t.yoa.k.hb3.17iq.rnt.1d7s.ktj.90l.hl1.2tb.mta.39s.gx3.tcm.2o7.1drn.99b.1bki.lr7.1ee7.i5u.inv.17bc.5k5.0.0.0.1.mjk.1aty.1ei6.0.0.0.g5t.4.9ko.0.126g.1dk4.prs.16mb.enx.18du.1.1ccw.1e86.13w.im7.1.m9i.1bu7.10po.ngz.13th.109i.g8l.k2y.yk3.ccs.15hf.g8k.iff.p9.qp.7w6.16hn.1eka.ebs.k7d.ha1.8xe.rqi.1csx.13q9.rm0.w6g.la8.1agz.1.50o.0.qm7.nsd.2yg.0.z4l.kyf.1ect.zgq.5cm.9.1.19l8.e8h.kj8.12ok.16go.5p.q68.15qk.6x4.8yn.5t2.w05.1bhf.3ra.znm.wia.0.19ya.15dk.ppo.0.ymz.dka.14xu.0.18tk.1ekf.1cit.1br4.8jy.16vm.epp.lkx.19b1.1cfa.78l.1ekc.146e.ece.dzv.1b52.1a3i.kmk.ekg.1ek2.1eat.fcp.1e0k.138p.u4n.1awd.oks.md.0.1ih.n22.9w2.nhy.172s.vus.16jm.3dn.26e.7zo.1b7a.1d3f.knd.wsn.thz.1ekc.jjj.lso.9e3.6th.191t.5ho.6f.qfb.r4y.55.52d.c48.q4w.4th.4z3.13r8.125x.3lu.xtp.bde.n5k.1.1.1.1.1.0.0.1.1.0.0.1.0.0.1.0"
				),
				reason:
					"read 0's PgGetSequenceData joined to its match of PathNpoints at `r.allen(v6, 3358, v10)`, both range_80: mask 3358's entry is a range formula, `(A && B AND NOT B &< A) OR (A @> B AND NOT A &< B) OR A -|- B` (allen/table.generated.ts), each disjunct a GiST descent of one atom beside a NOT no index takes, and the binder judged each arm by its index's conditions alone, refused every arm with a NOT and read PathNpoints whole: its Seq Scan of path_npoints read 501 pages, past the 12 of a keyed read by its own conditions, with every table skewed, never vacuumed, counted empty, analyzed and large (lane S-PHYS's gate case). An Allen descent answers its range's other atoms as rechecks of its candidates (sql/bind.ts OneAccess `rechecks`, answered), so each arm is read per row of PgGetSequenceData through the GiST index of PathNpoints' range_80, its NOT the filter; and the page law keys a GiST search by its candidates (page-law.ts paidOf): the `&&` arm's and the `@>` arm's Index Only Scans each read 283 pages for 423 candidates, 141 a loop over 3, their filters removing every one, within the 2 × (3 searches of 2 levels + 423 candidates) they key",
				since: "2026-12-08"
			},
			{
				token: ReplayToken(
					"test/pg/physical/serving.test.ts#everyRequestAGeneratedWorkloadPlansIsServedAndEveryIndexItCreatesIsNeeded:-:0.3.1.1.1.1.1.0.1.0.1.0.1.0.1.0.1.0.0.1.1.0.1.0.1.0.0.1.2.1.0.1.1.1.2.1.1.0.1.0.0.1.2.1.0.1.1.0.1.0.1.0.1.2.1.1.1.1.0.1.2.1.1.1.1.0.0.1.0.3.0.0.2.0.r.24.p3l.j1y.2.29t.2.15vh.cfv.w1n.dkj.7jw.1cdr.e62.4.v97.1ejx.uwl.n37.l82.h6i.o2.c9l.6jn.jq9.9rc.1c34.17b3.jb1.19j5.16js.106u.p78.tmq.1egf.ty.211.cg.qsx.lyf.979.xnq.189f.14wv.2.mb8.3mb.123j.vql.3ex.lsf.x8e.fmj.skn.ju7.4ub.19im.15qz.13w3.r9a.4zr.7fh.7bc.n03.1.7.wfl.121o.1qb.1an8.bge.1cuo.2.dr.a5l.9gc.ve1.1az4.16sb.dip.5.6ha.14eh.1dj2.1s5.106e.2bo.19jd.123l.1con.75w.14ni.101c.a2v.0.7yb.wwe.183g.12ca.1rm.19q4.k4g.f83.0.bpp.17ap.4ju.1cqa.wb.byo.gt3.128o.jp4.1bjq.ze9.1553.16x1.184.lej.t95.jrd.1civ.7xn.ujq.7x.rwk.jfy.f4k.jov.9b1.jcq.ygz.18mh.1663.2w6.1ekc.e8j.7c8.vug.12g0.4u7.127t.19nx.11sb.xni.gqi.upn.14wu.7fi.1868.1b0c.2.3.b.147.1b5q.16rc.ke7.1cck.v5o.jdh.nk.y8d.16gj.u3z.ap.mcw.5ty.3mi.5pp.dpt.xlw.kzf.l5h.1b7b.x1p.1ba4.7g.1chz.5jk.71f.hsm.18um.usf.ovo.ftu.l14.1eij.1d75.qe1.2x7.dsp.dg7.11ti.1j.cli.40b.9bc.cbz.v0g.1ox.c9q.bv.jf9.22b.ley.0.fvs.39.alv.t4o.1dvz.175c.5y.ebt.13go.1324.nks.flp.cos.69v.7nz.32f.14is.tgc.18dy.dnw.bh8.dmt.14qp.1eh3.ejb.12jl.121t.ky7.12j0.kz7.72g.azy.vbn.n6c.117v.s4i.q9e.1ekc.1d5j.0.1.1eke.3bb.12j.30f.1edt.t32.14du.0.1.jgr.61p.5kk.0.0.0.1eh8.g8s.1e3y.3.9aa.1bvs.s0t.vm2.18x0.17wg.dh5.jgl.11au.1.pdx.1cdn.j4q.3fz.2.r.1eg0.4fe.p9x.jz9.14wm.2xv.1em.wlo.158t.u6p.1e3o.e7n.52o.2qg.ts7.18x7.1eif.1495.1d91.5j2.9oc.139f.n10.srw.27f.e4l.x2z.1ek8.jn4.6p1.sk9.1cr6.153e.ye6.8k.10xy.tm1.1doj.hp.17xz.np8.sg3.yqr.bvx.15lj.1e7n.10v3.4ff.1dvi.2kc.h39.joy.1dbt.18l4.4.hd.tx4.1l.pao.vup.3ie.2.3fw.10s0.kqn.bc8.2aq.w6o.15h3.175m.p45.6n7.bfx.wci.1dv0.2.bek.ogx.1r.143d.l92.kcn.j60.105g.2.1akj.19xl.nly.d4a.a.mjg.1ekc.18oe.908.kky.10sg.ysd.m00.10kp.17xv.722.ask.14bf.btq.1.iz7.89m.8ey.n3s.1.6k3.ycq.6f4.5mh.d78.33w.ckm.82o.1dwf.iio.12ek.jnt.6bp.i9g.bbp.va6.nqg.2.dhp.18pt.17gd.ffs.2.f3f.ilu.jj7.1556.s8i.c3h.2lr.7xd.o6z.1bar.veb.17pw.km.969.ofo.u9x.j6i.3es.144p.15a7.b95.1a95.l2l.14n9.liq.l1y.156n.8a5.8ka.v64.hl1.vta.a0g.api.1bqo.9li.7iu.jxv.nhq.1126.e4x.1ehw.mr0.dg3.q.bhe.16dn.145p.dib.bdi.i6.1a71.zt9.2.7tc.l9n.e1b.tuk.qo.10ty.14i5.c8n.2.l89.p0v.pn3.xlb.z5f.edf.ue2.n8f.x4c.17k8.1.167s.euy.18vi.157f.s.1czr.7rk.0.0.1.h.rm1.0.0.a15.h1l.dbe.3.lzw.18pv.nk3.182r.dgf.g4e.ywi.1d03.m82.2.vmn.4.9hq.5qo.43d.15kr.ac.4l.1.bnm.hfg.1ejh.b4x.1d9v.87z.uz9.mzm.9eq.qjs.38x.0.zcz.123t.1ehq.dyx.17f.1ek8.2ye.xyj.1ekb.0.11k8.1e0t.za7.4fz.104o.10o6.xwa.1.51s.0.12a5.1cpb.x3t.2.1eka.13.v14.fsj.5u6.hi7.1190.1h9.2.bho.17k2.3sl.j8j.3gu.b6.11vr.1cj9.9o2.ltc.uuq.o20.95.1ei2.w3s.19xi.19p5.2.k2f.gv0.9ck.mfs.zw6.hzt.l9k.wk2.1ew.x06.12fg.1drd.jyq.pp.2.nr3.1h.1c8.nxu.q9v.10b8.12dk.swj.umk.2.f2q.1e58.6xj.p0x.czs.i3j.14ly.1ade.yo0.xc5.gvu.14q6.103u.fb4.1dc2.rqr.b8u.1auk.2h2.18o.1caq.14xz.1eah.1d2i.17ig.o26.g77.1cil.9l5.pno.16fn.150b.ko7.hji.7oz.tyr.52o.2.f6f.1bls.zjk.1eke.1cb5.gd7.1agu.2.lj1.9ty.0.0.1.94p.168l.1tj.1.mq3.han.1.hqy.0.2.ppo.eow.1cli.17le.1174.1dnv.gvu.18fd.6s3.1b5k.2.1b29.yad.19xg.md.1408.1a5h.u1t.wbx.yke.hu9.146i.18t2.2gr.d0.10tb.1ed3.1356.16oy.pv2.gak.9fy.19xg.1ek8.2.lud.2li.112s.11ii.18t6.vhq.11sk.gap.1.kej.1dp5.184o.1ej8.2.54x.y4b.l2a.s5l.ri7.zff.8g5.1czr.unj.eqy.b1g.u4h.ysl.cq7.yr6.zxs.57w.111y.d.y7m.fl3.gf.14ag.wtg.14p6.8r6.147z.5og.11ff.tfh.rd7.n2q.2s3.1512.g58.1ejr.5zf.jzl.1v8.1a9d.17ib.pjc.ugu.0.zd.czd.ltp.mus.12ff.12it.8r5.14u0.f1n.x9p.23l.7pv.c97.12jz.e7x.1452.u3u.j6c.1.4k3.912.nvb.oys.1aqx.13zf.66h.isn.3.zcy.1ehi.14cd.14kz.8yr.pf4.y94.16r7.32i.1.117u.o1.187t.1ej5.1999.7yd.15m7.1bz6.46.12f8.bes.6ba.3qx.3.dfv.qrm.6av.gy8.820.rqk.13dx.ydo.olz.8jk.12jy.jbd.1b8w.h8z.1ejo.32d.7gp.164a.ryt.3mo.1ekc.233.19mn.suy.96t.81f.11z8.12k2.sgz.43t.gtp.6gt.nud.1eke.2lf.18g6.134t.1bm2.t1f.bjg.1c02.swy.ugi.14hi.18f5.c5k.eh.19zk.1ee7.wpp.vf7.2r2.g58.0.4gw.17ej.uvn.1e81.4hf.nca.16mc.wqf.hlv.syd.n1g.174e.7p6.18ax.rzz.b2e.ggo.ux1.dfp.1ekf.zgf.0.zre.57h.jhf.12tf.1446.b4z.5pm.1935.cuj.1679.tsu.4kr.jh1.c2k.ojr.106l.13j4.0.0.0.0.1.14.bxe.1.1aju.0.2.3.q6e.19dm.1bwc.kpq.10og.177h.6pv.a0e.2nh.0.5tk.qe5.bev.1.a3t.wf3.19kx.12lt.12x1.fkz.142z.1.i54.1ddz.sv0.w5.2.sm0.73f.gki.18wf.li8.5n.1a.1e97.72d.12se.10p7.cho.xem.8uk.hrq.y6z.kh2.t70.ugg.ivj.84o.gql.w25.qju.as6.s91.gp1.1ekf.muq.167i.5d1.9hr.khz.qkk.xy9.7r6.pjc.yen.tju.ucx.gb1.tck.1496.15fd.i6g.al5.t8v.10hr.170k.r7z.9kk.1cu2.zka.eil.xm8.xas.vh9.uiu.xts.5t1.j55.1en.2.qwv.8lq.15xl.jmt.20d.7v2.x8x.7y4.3qp.1ek3.15pm.6.zbg.2.3ld.pbn.n71.nnv.vtx.cg.e7p.e6v.1.f93.n0s.m8e.1bp4.99f.13u7.t9y.n5u.8db.1ekf.16qu.1ekf.lrr.1.czq.309.l2q.2i.h4.13id.14p2.qv0.0.1426.14gh.ubf.zj0.ayw.19zs.17ke.prq.wx1.f8p.1ebs.cyi.q93.7vk.6r9.tyx.23d.76k.7us.1bii.4.t6y.1.gtp.j4x.pbo.s.uws.0.0.0.0.0.1.fqr.1bee.13kk.p4d.1eke.8.10g5.ozl.wm1.18iu.h64.yk6.qig.3.10yq.46a.iu1.4qk.1081.znr.o3h.1ei4.f7h.1.1br2.e1v.18t0.i2s.2.17nq.13fm.dh4.1c41.o43.6w3.1ekf.14or.vd0.8kx.edb.14l7.2pd.bkl.vi4.104d.1ekf.3l4.7g9.5pc.14tz.1ef3.3.vvd.1daf.lth.bm9.h5d.3vu.beh.1efn.2a4.szt.upk.6a2.1bio.33f.1b3c.mir.kab.zpo.3rl.gsu.17u7.1dk3.8fp.1zr.5pq.cqs.1564.4kb.dd5.1c94.ty0.pqw.tku.65y.17h6.1xs.xrd.10vp.hwh.1.1bn6.p6k.lw1.22u.4f0.2mh.lt9.1891.0.3y.1ecq.lid.zzv.5b7.1di1.1.28k.pyb.bzp.1bqj.rym.6gn.r2h.1514.6of.14i3.pw4.lha.qzc.k8v.mtl.fdr.h1u.11dv.pb1.1ja.ceh.2.qkz.c6a.cg0.d0e.v9y.at9.18dn.75i.17wm.v5v.ejt.14at.1a2l.13av.11d3.p5j.ao3.17mu.108x.18ru.28n.rm5.1ejl.46p.2i.8k6.122s.nmr.1n4.l66.mt0.17th.g76.8r7.2qw.7gr.hup.c16.82w.gsn.1dig.mez.15x0.6an.1a5a.1cw9.1ekf.1aq0.naz.bnd.147p.nfr.fmf.12t0.157u.271.17tr.qgb.rv5.6j3.o4y.pbp.2.8iz.8jw.ekq.pk2.16u2.1cu6.a69.qsb.8ea.rn6.1.bwz.s.19y.12lw.16gs.18mj.q87.1.ia1.0.3.ql1.1ekf.0.119k.bp8.lz.0.0.0.1.1d5w.1a04.1dy1.uam.1btp.1dwl.spc.1agq.1d3n.1azs.don.4e.11lu.2.1e4v.er1.107s.115n.12ud.ewg.18h6.2.1.10.ifp.1at2.1c14.2.1ekc.7y2.13kx.p9l.ps8.r9x.km1.10dd.o1n.2fe.jm9.wr1.1ekf.dcw.ibc.x91.1ekc.jqh.ms7.4v2.1ct8.g3g.d2.59e.dz3.7xe.13gl.bao.ovp.1bn3.110f.hm9.3l9.97j.jj1.0.f.5xs.395.z5q.13hr.1hq.yih.fgu.1d40.rb4.ave.178j.fg.130c.wjf.o25.yc7.jld.15kb.1e8t.ew.gf5.48c.17v.69g.p6x.1.1ebh.ifz.15zt.mzl.ru4.1084.1a79.h7u.3.1tw.ns9.1bi1.11f6.yih.3c.948.14m6.15m2.2.urt.y.1d5d.fr2.1dz6.1wv.1du5.11lk.1ax1.y4f.13tx.bh1.56h.187h.xky.yuz.grz.19tk.8ye.77s.10nz.84s.15mu.8s6.1.u.ogr.yor.oz2.1be0.13oz.jhf.10ad.jry.bvj.3h8.n5c.wgc.1ej4.ohi.qwd.3os.2.1awg.yl8.8p9.wmt.3.466.187b.1dvx.126i.hte.uct.uux.r9q.11k6.6sr.18ea.fr2.zew.19tq.12tf.y1f.12bl.1cxi.lo5.3.eev.11rb.5l2.1cvx.160m.xib.88a.omv.1bty.p1z.p7q.sil.18oi.zrx.14wr.shz.1e5s.411.5ky.13yy.uya.158r.15gc.acc.12wb.ob5.59y.4qc.1dug.5wn.11hd.v4b.19hi.w7m.3d2.13v2.178h.sfm.7fl.w72.oh8.1ek6.k7l.tn.crn.pfl.khw.tlt.ktg.gp4.crz.11j4.uk5.1arb.15a4.154q.4l7.1btf.da4.v65.16m9.t0t.7ys.7p.19t7.r9o.jsl.1abq.kgj.nz9.nsk.1a5a.jm7.1.146n.qa6.inp.o8j.1drb.0.0.0.0.0.0.ts4.14ng.d54.0.25e.x12.65f.fl4.1efz.17m2.1.vr6.169t.wra.zlc.2.13jz.1b6d.7i1.uw5.l9e.418.1css.1869.106k.oyy.inq.l6c.14s.g57.15is.3fr.5z9.q9k.kx9.14s9.qn5.1d3o.ih7.1dn0.7n.17hs.12hw.ryf.pra.5tn.rdw.1e69.ugp.7nl.iv4.18ly.176n.159z.1ekd.16tl.o3k.1eih.1e89.v52.oex.nqx.199n.jl9.19a0.int.1832.nm.13v4.1czp.1al3.17tu.1a6v.wbg.vu3.1ek8.f3m.wrs.0.y3m.10m7.124q.0.nse.ctk.45s.1bl0.14sd.13z9.1.ysl.8lr.1cyd.h31.o6x.1a7k.11j8.wgi.k5v.kc6.4us.ifj.149h.1.vcm.ag0.127i.1cj8.2n0.0.r5y.807.p3g.h8k.v1h.anl.1c5w.9.i6t.16s0.ii5.1eke.cbs.1dyt.13m5.q4z.ai8.ens.rzb.5bq.1ekf.44.16jj.173q.uub.1.17u7.tpl.17nk.2b8.9i2.0.0.0.1.1e7e.1ekd.1.vgy.0.2.dt2.3jl.1ehi.r19.159n.ue6.17c9.arm.sap.cnh.2.10bi.u35.kpw.12e1.49h.mbu.1abk.19wt.j83.xv.y2h.13a.nx5.109d.lhf.xi6.1315.er0.fdh.163p.7ij.xqn.2d8.0.zic.rk5.mij.hxv.19v4.2r3.2.1e7w.u3k.el9.z2o.mnf.1ekd.4zu.1bcs.2.1del.v33.10ty.kc6.wsx.qtk.foy.wku.onz.tgm.1ejb.16i9.15xd.8kt.s9d.2b0.160v.146x.qsq.ozn.iz0.k4z.162d.bmf.wbp.jjt.1eia.6fc.ksg.h72.rwl.y2j.qos.pw5.owb.4.1252.148a.196x.ypy.15pb.9cr.yyx.30h.xcz.180f.14cn.15ei.5lt.j4m.37.qtv.15de.rua.886.1r8.10gv.qei.9b9.c2e.gf5.16o7.1.b.1lq.59i.b00.teo.16kk.iof.4aa.2.em5.12ya.dgn.5lb.tpv.770.jp9.5yd.1.owd.rr1.12c3.1ceo.mwm.g4d.1dhg.1ek0.833.i85.is3.t4k.1bq0.3.f4.7zi.row.kkv.44i.41f.16cr.3h.h3f.kon.1d4z.xrt.irr.1ad9.el6.gbj.1crv.1eim.18et.1an4.ruz.19k3.bjl.q35.2l.16kd.wgb.t1l.ig5.dsm.13xm.194.33a.ady.dha.10ib.1bbk.15hi.kim.5hn.j8c.116v.1gm.1ek2.9fn.1brb.i2d.z3s.piy.wz6.9cf.2f4.cbo.me8.1302.11kw.m6m.125a.1edf.1a96.1292.1efl.1eke.14c1.178z.kir.du2.1cac.x4u.1146.tu5.pwy.t9o.6rl.3dz.ndk.kpz.6em.x6.d1b.9f8.2.601.wpa.ti4.czl.oig.1asq.cfj.1ast.gt5.15az.3uw.2.vh3.qa5.rcq.175h.j73.1ee7.78q.q15.16zm.16fm.0.0.0.1.ann.19ui.0.2.1ekc.115r.vr9.x8h.m6x.af.z9m.lif.tk0.j15.at1.uf6.1ek7.4e6.4ws.bgg.1e5i.kxp.190m.x1f.sl8.1eiq.0.2.1eke.p6b.5qk.wva.1d0.1eke.h82.658.2.u88.134f.1ek5.4l7.qus.g92.xhp.xj.1.6ve.4ms.xsv.yyw.1bu3.7jw.13v7.13os.1c2a.12ye.6u8.1ekf.yx5.c0i.16d0.1bx5.mad.16dn.ltc.61s.9ac.p3o.1dyw.ox4.v1p.ynh.13nh.tj0.vjb.o2a.n9m.2.jzx.847.mqu.1dxk.1c3r.l2m.l8c.0.vgb.mt3.14yz.pav.m6m.2.6a4.y9u.jla.6p3.9ck.b4e.1ek9.m9s.2.7m.1587.pak.wue.1ae3.8w9.bgd.3jw.17d3.1ej0.148s.ddq.15ip.184x.19xs.7zq.175r.2.3no.xq7.1cqt.afh.s6z.kge.bb2.1ah9.3qr.t57.a7h.17nh.16f3.1d36.1ejl.8bp.u.wzh.xly.rx2.jey.1r.1pw.16cd.o87.19q2.pew.17vn.1kp.pft.16h8.80w.vf8.n4g.yr5.1a4r.lfx.1b1l.iec.vrs.e5v.lf1.14su.w5j.w3r.j2t.13ke.ve8.t4e.12t0.lr5.n6.q1l.1djv.elr.1cjh.xuo.itj.qau.1e7y.13b6.3xp.1.xo0.1a63.cig.hr8.184p.0.1.160p.0.2.17rg.1eke.0.ftp.1.12p.f.gf0.1.io.130o.0.0.gns.q0d.1ru.2.1dyh.jpd.h6u.10gt.qxh.tb4.d7p.ql0.1.bfx.10dc.1asg.5ts.1.1ek5.wry.zy9.hu9.48.ak1.4b7.qgn.vbz.kkh.8q2.19pz.czq.153l.4fx.1c98.75r.tlf.nx.vvw.v8f.1ly.1kl.5ui.zzh.5fo.1ejn.2u7.a6i.12ni.1bkn.1.14ll.141u.18m2.212.5.1dgc.cij.183e.1.16rq.160y.8gb.n1n.11y.17cs.bqv.1.nf1.lmm.hkz.1czs.425.12nx.b7.3z3.7.pf9.1ej2.1abl.peh.dhn.yfy.bym.125w.1abl.18oh.811.1d6m.4tz.190r.4jb.7ab.xug.832.1ebz.15fr.46k.rzd.fjz.6hy.8zu.e9t.17xh.12vq.52d.1bs.1ml.yv6.x02.12sq.1m6.j58.pcy.241.wia.16f3.ive.kh5.v4g.3rh.0.jpj.1997.1l4.jcq.g6g.197k.4hf.a7a.1ekc.hq0.1d10.15ss.sep.a4d.ozw.8es.v1w.ytd.b94.6gr.l0q.1du9.47.x7f.t2h.11ud.1.0.1.0.1.0.1.0.1.1.1.0.1.1.1.1.0.1.1.0.1.0.1.0.0.1.2.1.0.1.0.1.1.0.0.0.1.1.1.1.0.1.1.0.1.0.1.0.0.1.0.0.0.1.1.0.1.0.0.0.0.1.1.1.0.1.0.0.0.1.0.0.1.0.0.0.0.1.0.0.1.0.1.0.1.0.0.0.0.0.0.1.0.0.0.1.0.0.1.1.1.1.0.0.1.1.0.0.0.1.1.0.0.0.0.0.1.0.0.0.0.0.0.0.1.1.0.1.0.0.1.0.0.0.0.1.1.0.1.0.1.1.0.0.0.1"
				),
				reason:
					"ToRegproc read per row through its index on (range_40, Bool, Isparallel): its Index Scan ran 2300 loops, 2300 descents of 2 levels, and 5 of its keys each matched a row, which EXPLAIN prints as 0.00 rows a loop; the budget read the product of that average and its loops, none, and refused its 4604 pages past 4600. A figure printed as an average over its loops is read as the totals whose average prints it (bench/harness/explain.ts admittedTotals), up to 11 rows here, so its 4604 pages hold within the 4622 the most of them admits (lane G-SERVE's case)",
				since: "2026-12-08"
			},
			{
				token: ReplayToken(
					"test/pg/physical/serving.test.ts#everyRequestAGeneratedWorkloadPlansIsServedAndEveryIndexItCreatesIsNeeded:-:0.4.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.0.1.0.1.0.1.0.1.0.1.2.1.0.1.2.0.1.0.1.0.1.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.0.0.0.0.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.xpn.0.0.0.guu.guu.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"Rel0x0 read by a union of two rules, `r.gt(v4, 0), r.lt(v6, 0)` and `r.gt(v4, 1), r.lt(v6, 1)`, each arm an Index Scan of a partial B-tree of bool at its tick0 bound: the first's, at `tick_0 < 0`, holds no entry over the filled rows, its metapage naming no root, so its one descent reads that metapage twice, 2 pages where its root level read 1 (test/support/advice.ts heightReaders).",
				since: "2026-12-08"
			},
			{
				token: ReplayToken(
					"test/pg/physical/serving.test.ts#everyRequestAGeneratedWorkloadPlansIsServedAndEveryIndexItCreatesIsNeeded:-:0.2.0.1.0.1.0.1.0.1.0.1.0.1.0.0.1.0.1.0.1.0.1.2.1.2.1.0.1.2.1.0.0.1.2.0.1.0.1.0.1.0.1.0.1.0.1.0.1.2.1.0.1.2.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.1.0.0.0.0.0.0.1.0.0.0.0.0.1.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.pa8.0.2.0.0.0.0.0.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0"
				),
				reason:
					"read 0 matches Rel0x0 twice under `r.or([r.eq(v0, 0), r.eq(v5, 0)])`, ordered by Bool: its statement 1 reads Rel0x0 whole, its Seq Scan's filter `(InitPlan exists_1).col1 OR (bool = 0 AND (InitPlan exists_2).col1)` running the first EXISTS's InitPlan, an Index Only Scan of 3 pages that PostgreSQL hangs on the Sort above it. The budget took the InitPlan's pages out of the Sort's and left them in the Seq Scan's, refusing it as reading 170 pages past its table's 167. An InitPlan runs where an expression first reads it, so a node's own pages are its buffers less those of each InitPlan its own expressions read, wherever it hangs (bench/harness/explain.ts ownPages, `evaluates`): the Seq Scan's are its 167 (lane S-ATTACH's case)",
				since: "2026-12-08"
			},
			{
				token: ReplayToken(
					"test/pg/physical/serving.test.ts#everyRequestAGeneratedWorkloadPlansIsServedAndEveryIndexItCreatesIsNeeded:-:0.4.1.0.1.0.1.0.1.0.0.1.0.1.0.1.0.1.0.1.0.1.0.1.2.1.0.1.0.1.2.0.1.2.0.0.1.0.1.0.1.0.1.0.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.0.0.0.0.1.1.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.0.0.0.guu.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"read 0, a paged union of two rules over the closed Bool, each held at two unequal codes, `r.eq(v4, Red), r.eq(v4, Green)` and Green beside Blue, so its own conditions prove every arm empty, and no arm reads a placeholder: the union states its first arm alone, `((SELECT … WHERE false))`, but its reader's derived table was taken for the UNION ALL PostgreSQL pulls up as an append relation before its arms were judged (Binder derivedEntry, pulledUnion), and PostgreSQL pulls the one arm up through its parentheses as a plain sub-query, so NO_GATHER(r5), the derived table's, was matched in none of its statements, with every table skewed, never vacuumed, counted empty, analyzed and large (lane S-ATTACH, sql/bind.ts Binder #derivedText, fenced)",
				since: "2026-12-08"
			},
			{
				token: ReplayToken(
					"test/pg/physical/serving.test.ts#everyRequestAGeneratedWorkloadPlansIsServedAndEveryIndexItCreatesIsNeeded:-:0.4.1.0.1.0.1.0.1.0.0.1.0.1.0.1.0.1.0.1.0.1.0.1.2.1.0.1.0.1.2.0.1.2.0.0.1.0.1.0.1.0.1.0.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.4.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.1.0.0.0.0.0.2.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.11xc.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.2.cn4.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.coy.eiq.11d0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.16y2.0.0.0.0.0.0.0.0.0.1.0.0.0.0.kfb.0.0.0.1eh2.xur.182s.3ec.hvl.0.0.0.jv4.5.1cjk.eyf.0.8u2.3gz.1628.0.18o1.0.0.0.35h.f.5uv.1dys.m37.6t.1ekc.g7s.3.vpy.15mh.1a1i.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1dnx.5vf.qw2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1eke.8b0.1doi.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.ie6.jpk.cdm.1ekb.3kx.smi.op6.1awt.inp.x5b.0.0.0.0.0.0.ymy.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.s0s.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1dr2.0.0.0.108o.113l.boi.35v.ol4.0.0.0.ze3.7jr.fmx.bw.0.1dxb.0.jml.0.1eka.0.0.0.1.90s.wte.8ps.19pj.19ii.1dli.oux.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.nsi.172i.1boi.11c0.1eae.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1.0.0.0.1.1.4.2.4.0.0.0.0.0.0.0.1.0.0"
				),
				reason:
					"read 1, a paged union of two rules over Rel2x0 at its parameters, each held at two unequal codes of Bool, `r.eq(v22, Blue), r.eq(v22, Green)` and Red beside Blue, so its own conditions prove every arm empty while each reads its placeholders: each arm stays in the text read `WHERE false` beside them, a dummy child PostgreSQL skips, yet each arm's item was a member of its reader's append relation, NO_GATHER(r4) and NO_GATHER(r8) matched and failed and carried where PostgreSQL planned neither, with every table skewed, never vacuumed, counted empty, analyzed and large (lane S-ATTACH, sql/bind.ts statedSetOp, Binder arm)",
				since: "2026-12-08"
			},
			{
				token: ReplayToken(
					"test/pg/physical/serving.test.ts#everyRequestAGeneratedWorkloadPlansIsServedAndEveryIndexItCreatesIsNeeded:-:0.3.0.1.0.0.0.1.2.0.1.0.1.1.1.0.0.1.1.1.2.1.1.0.1.2.1.1.1.0.1.0.1.0.1.1.1.0.1.0.1.2.1.1.1.2.1.2.1.2.1.2.1.2.1.2.0.1.2.1.0.0.1.0.1.1.1.0.0.0.2.2.3.0.d.qr.b5t.13p1.3.9ow.1.t3m.1ejp.81i.knz.1.5bh.14mr.fit.pht.1466.fcl.gwh.glt.0.apv.1cz0.gk1.9pj.1546.1301.3.15xf.dhv.10uf.64e.na9.2zv.1cqj.lfe.17vg.11ym.2.7ky.e.ndb.sak.1efk.9md.1d7.ezx.bd3.1adq.1c5z.vnh.hyy.ybu.iiw.5qt.1e0o.h4m.l8y.tak.17gs.vds.2qs.bdo.ud1.tp3.180n.co1.1ejk.4.18hy.pko.oo4.69j.9.4.1avs.15tr.1a26.41a.ude.y5x.ydo.0.1.1.wb1.7rv.wsy.1ar0.15nl.o8z.1ek7.5fy.fre.12bu.a4d.b7.s2z.16mo.cop.ngm.14wn.k82.1ejl.j2e.xcp.13oy.jyq.17n4.1e2m.euu.evu.18v6.au.13l9.1py.0.1.1ekf.n35.10gq.e2s.1ekc.bdf.mwr.1.l08.0.2.ehv.1ejn.1edm.r11.1.sko.14tg.mr.0.1.sef.1.1.2.15ku.v7m.t4z.b0.1cu.9k5.12p9.12ij.btu.1eia.xhh.4v8.0.33f.3.mya.wam.qd1.t0d.1.pfq.1cj3.1dvg.1ec5.2.dbi.1ek9.iph.68r.4l6.yk0.3va.1akd.crc.mx7.h0e.vsi.1a9a.1ekc.85x.9l8.cow.10l6.k06.1ekf.dt0.k4m.4ot.5p.tb4.18f9.mej.jfs.p0t.3kx.ooe.4bv.bck.m03.hck.ft4.1ec1.m4.ybw.s3i.zm8.s88.11xm.cjs.up9.19de.p8o.oql.d0e.wa6.uin.an.14aq.v1s.1bmu.v3u.j0u.zxt.hj5.b37.18eg.bs3.0.1ekc.khw.q2l.3.p6p.14l5.15n3.eod.3.6ey.ht4.p49.h4u.2.etx.syl.1e1f.xdz.80y.0.gnu.sbb.rf2.j0i.19hm.18uw.12rf.n2s.glu.l8s.0.1ekf.o9s.19gv.dc9.yrs.zzo.qc8.2.ffw.qnx.ov.1dgv.34g.xt7.1457.qcz.6s3.9xm.vks.a.if4.i16.53v.b73.i23.k8s.v11.1e6i.m4q.yxk.3.2un.83r.11km.m8.cmr.121o.2lf.1ekf.2.y2q.pul.qmp.o6v.2.21x.1e4f.1g5.1d0n.8fn.25z.12vq.p0a.1alj.uhg.18mn.o9n.fqw.fcj.1d4t.xtw.10eo.zpt.15rh.1e76.2r.19ti.yvu.w8u.ff3.1ei9.4r5.d5g.j5s.1bcl.etj.18lk.1c76.15ag.p65.1cyr.1egq.uwa.1448.w6w.6yp.k55.5dm.39z.19ty.ggi.gxd.1eh4.8sx.1ye.14p0.hb1.15oa.1bgt.wk4.iws.a9q.89l.shu.15q7.19uo.prb.1.ric.123j.1t6.134l.1b4d.1.q.11vx.nqq.ckd.cmj.4yi.yy5.0.0.1.1cua.9y6.0.1.dwu.18yb.1eea.i0s.5ik.49m.evy.1brq.m5e.g1q.quq.crd.sy3.2.1eft.3d.ior.l9l.1tm.1472.56a.hdj.2.sq.6li.16f2.ocx.1afr.ctr.1ekf.jrw.2.1cre.oob.mn1.kso.z76.pql.x2w.tl1.qcy.o.1eji.5xn.jx4.1ekf.ywm.1ekf.792.1edj.lra.ahs.kq.uo0.1cz7.19rj.uu7.mwt.oz4.531.nwv.9hh.1o.mhr.4.wci.vpk.dvw.18wj.1d5y.1c8m.1e28.1a0t.19m4.79q.pbf.19fs.13ei.dt3.uv0.39c.12fv.1ekf.19ra.9tj.1egu.6j.t87.b7d.14ko.18o5.13dm.10ma.2o.0.7gt.zvc.ao.0.axd.15zd.9j0.ygq.1d0u.ntf.1.jd9.g91.sbx.19hl.ohx.1efp.pqa.146e.1785.17j.1dl8.7oo.jgc.2.1eke.1181.rrd.pbr.1a4s.8ym.6hr.ezk.1eia.16th.moq.tb5.1bqm.14vt.103z.11nl.50d.12hb.101t.1e0b.ab8.hg.38o.pw9.9l3.10pb.xqn.i66.11fp.uzw.tjt.gj9.1bp1.uh3.v4e.k4s.5.1768.c42.1sh.1ek1.yc8.p7z.k8o.phx.1c8t.1ehv.ako.n35.17nf.11lq.bny.u54.vt0.jf0.w3w.194d.18ue.jfh.g9a.876.19vg.0.0.0.0.1.13v8.1dke.1.6gl.0.2.dkm.1rz.3a.14zj.bf1.18pq.eh6.n24.c2f.yv3.2.uod.10zs.myz.aua.vwr.13oh.19bh.h4u.vxf.1bm0.15qh.6fr.8ms.4vj.1byf.t6b.gqv.z2x.h7z.11p.196a.h6u.ce6.2.1ekb.15ir.1ecu.ydd.ixk.14yr.ga.ecu.2.ifc.e3i.hzs.1cns.21y.1411.1bg2.d83.2.o20.1efc.pae.g2p.pht.8vn.1d2y.5t9.6bd.1ekf.f4m.13se.ryk.8jk.300.cht.9li.xj3.tsg.d8u.qnz.r.jle.f68.x2j.cyf.0.1k.157j.ray.osd.15c6.jv5.b7g.jwl.i.sl5.3b8.1c12.139h.unl.13bg.lix.1ea9.n8a.pym.zsy.tb1.2.n9d.sny.16vt.63w.6b8.d0g.glc.18g1.eoz.1bz4.cw0.1.19ij.1.1a5w.11cb.1adj.p8t.yqp.n9p.1e9i.1ekb.3.4k1.ldx.ty1.11px.17xr.1bvo.501.14f5.11xy.2.1a66.p2x.8cm.56d.cnp.1ck8.12df.7zd.ajo.100v.3ex.foz.n9y.14mf.b.nq5.1ddz.2.852.c69.3f4.18sl.n3l.m3g.183t.166j.7cd.hz3.cal.h9d.zud.rp9.12pg.19bc.14.5di.eqj.1cd4.10yu.dl4.168q.1atb.17di.3ky.1gw.ulk.7qb.s7t.1eji.17yn.cny.5ii.2uz.164z.7dv.1d3y.hav.9i6.err.jf0.jji.thp.1bgl.nhj.13ou.11y.her.1av4.197u.yi2.f3a.m8t.v92.ipt.zah.15ti.e4j.1e3u.1ekc.qk0.1.k1w.53l.uwk.109t.1bmi.1.0.364.skw.gv5.3.1e59.d4y.1.enp.1.1.5nv.gl2.1ckz.0.0.0.0.9fk.f1e.0.1t.19q1.19l3.y4y.y8b.2q5.2.1eis.14ww.mvb.jgq.10wb.nk2.1dwb.zw1.1.7xc.17w2.91j.3o.18c8.p8.ske.5nc.168t.46w.5ys.1dcv.15xr.tvw.tyv.1ekb.6h3.11x9.wly.14yi.c73.1270.11u0.bw2.1bgc.16bf.1ekf.khi.oih.19zb.155s.0.dev.0.v2.1.fh0.23.vw1.11mq.vct.lyv.kcz.2.ezz.suj.18ac.ejz.54r.dhd.c4p.evz.xej.xvf.i6l.1bp2.19mq.122l.vx4.15vy.x80.3.15ed.edb.p24.h8h.10nc.v7y.16bz.5p1.nxn.nm7.1mb.5bb.cxh.rrk.19cd.3og.g07.w5b.1dpa.13hr.we0.s1f.177y.1d8z.tma.19zo.g93.7tr.n0e.q8t.xc.hyq.wo6.p1.bl.130k.san.klr.12fx.1d77.1127.18cv.5us.iho.nkq.2bl.vc7.4xn.374.gjj.mc3.ugm.1dl3.1ei0.14ph.3j6.2r5.174x.lsq.k91.lu8.1as5.vo7.cr1.ygl.nqf.xq1.9pa.9r0.vvb.38a.14my.1eig.1c8p.m3h.1e8m.yyt.znz.14sc.3iu.hhb.y19.286.r2w.2dt.r14.tq9.x0f.gw1.y7t.1dvj.ptw.fd8.1.143l.457.d03.rtv.p2q.0.1.xt6.0.1.1a4a.1eip.1.1clx.1dsp.upn.0.0.1.11bh.0.nbg.s04.12m0.1tg.1906.182a.oam.b4s.ltl.7si.li8.1.347.1a.164r.etw.u1n.uj.1370.2.8y9.lkn.gvp.oy7.18aa.lph.1a0i.5t.2.767.12m8.1cgn.myk.1byv.k6x.lcn.lh3.1352.ugi.6ov.13ff.1ci4.190o.x4i.m40.1a1i.ne0.vv4.je3.dy3.59t.1ami.1cn3.kg2.3wu.biv.18zf.1b78.hiw.cca.11ds.rg.xyn.1ekb.d0z.3.sq5.ks.5a.17dp.15cp.1ekc.ndh.bv8.3f.bkl.m61.mz.1e7z.1eke.19az.xlj.18vc.dfk.1gu.113v.ezu.1a9s.m.2m8.db.0.qrb.jg9.198h.0.1cy8.1938.bm5.rxd.3h3.at.1.1e70.i5n.127m.1ac8.7yr.j28.an2.12t7.10io.d68.7xm.d6w.16rd.ixd.jcz.m.go2.4.z0w.1abm.16z.7bc.3.10oo.8rt.hdv.qo9.32y.gbo.psw.xkg.4vo.74f.z8r.cxx.uun.10i5.18ue.d8r.nkl.m2p.ov.2rn.10id.zom.d6a.s03.17ow.x7a.dqb.ai.k75.7po.csg.k7a.dds.lg8.4xi.7bu.3.1e6e.ok3.10ca.srj.my9.985.dl2.nit.msl.11v3.198k.cd4.pfb.1a6c.1ekd.11fr.80a.w1v.oh4.0.1.1.1.0.0.0.0.1.1.1.0.0.0.1.0.1.1.2.0.0.0"
				),
				reason:
					"read 0's attachment whose child reads A and PathLength, PathLength through its B-tree of bool at A's HashAclitem and correlated with its parent at Bool, fixed0, field0 and range80, which no declared-key prefix binds, so the child is derived whole (cte-policy attachmentRead `whole`) and joined to its parents by a Hash Join whose Hash Cond names PATH_LENGTH.bool, fixed_0 and range_80, the child's DISTINCT outputs, its binding held in its index condition and filter: Law 2 read those columns as bound and read in a join's condition, where its set-join check read the same join as the item's pairing with its parents by design (test/support/advice.ts pairedByDesign) (lane S-ATTACH's fuzz at main 6b3b4210)",
				since: "2026-12-08"
			},
			{
				token: ReplayToken(
					"test/pg/physical/serving.test.ts#everyRequestAGeneratedWorkloadPlansIsServedAndEveryIndexItCreatesIsNeeded:-:0.2.1.0.1.2.0.1.1.1.1.1.0.1.1.1.0.1.1.1.0.0.1.0.1.2.0.1.1.1.1.0.1.0.0.1.2.1.0.1.0.1.0.1.2.0.1.0.1.2.1.2.1.1.0.0.0.1.0.1.1.1.1.0.0.3.0.2.t.4i.loj.h4n.1.ywn.1.1gd.uv9.xlf.nzo.0.1.2.xsa.m5d.cv0.1ajr.seb.13yi.10zn.k7p.id6.kxw.16nm.v5h.13iz.pj3.qn9.ai4.y2g.551.ao9.dkp.2c7.70.mch.khm.1amb.k01.rh8.iip.uum.gqq.103v.jif.82j.8m1.xtq.8nf.59x.2.da0.o49.51w.89u.v44.hif.blv.11hz.yq1.kun.1bzp.jgm.12gk.2b.fug.gzo.1bz.yn8.wnd.fzq.zkm.1ejp.8j3.kh9.0.0.0.1.1c4u.17t0.rzd.0.0.0.n.u26.xwu.0.snm.1aw0.gp7.cfk.1.1.1.fgp.143z.1.1.1.10nf.13iw.15eg.1.t8q.1.9ju.10cc.fp9.kyf.op4.4z0.k48.tkg.139h.eas.1c0w.w30.ihf.1269.zl1.qn.vdx.so5.z5j.0.0.1696.1aqu.0.0.0.yu3.0.0.0.1.1k8.7k7.2pi.1.1.1.wii.dkx.6nd.8ao.wi2.f42.bu9.tbw.dxb.6x5.333.tkq.bbq.okx.0.dhp.15mm.15dz.0.0.0.l2m.0.0.0.jwx.1c4z.o5u.a1s.1eh2.5tr.z3c.17.1afu.12na.1d62.1dsh.yhe.38.5m2.hlc.wtu.7vy.5ad.17ns.1.d4k.kqz.rg9.19iz.drg.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"read 0's matches of BrinBloomConsistent joined at `r.allen(v8, 7627, v3)`, both range_40: mask 7627's entry is a range formula, `A @> B OR (A <@ B AND B &> A) OR A << B OR A >> B` (allen/table.generated.ts), each disjunct a GiST descent of one atom, and the `<@` arm's Index Only Scan of BRIN_BLOOM_CONSISTENT_2 held `range_40 <@ c` as its index condition and `c &> range_40` in its filter, a recheck of its candidates (sql/bind.ts OneAccess `rechecks`), with every table skewed, never vacuumed, counted empty, analyzed and large (red at main 37631b2f). The filter restates no binding: `&>` has no commutator (pg_operator oprcom 0), so match_opclause_to_indexcol holds it only with the indexed column at its left, and range_40 stands at its right (indxpath.c). Law 2 read every operator as one an index could hold but an equality of two of the row's own columns; it reads each conjunct at the row whose column it judges, by the operands either side of its operator (test/support/advice.ts heldOperator)",
				since: "2026-12-08"
			},
			{
				token: ReplayToken(
					"test/pg/physical/serving.test.ts#everyRequestAGeneratedWorkloadPlansIsServedAndEveryIndexItCreatesIsNeeded:-:0.2.1.0.1.0.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.0.1.0.1.0.0.0.1.0.1.0.1.0.0.1.0.1.0.1.0.1.0.1.2.0.1.0.1.0.1.2.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.0.0.0.0.1.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.kik.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"read 0's matches of Rel0x0 joined at `r.allen(v2, 2016, v5)`, both range_40: mask 2016's entry is one disjunct of range operators, `A &> B AND B &< A` (allen/table.generated.ts), and PostgreSQL 19 read B's occurrence, REL_0_X_0_1, per row of A's through its GiST index of range_40, `range_40 &< c` its index condition and `c &> range_40` its filter, with every table skewed, never vacuumed, counted empty, analyzed and large (lane S-LOWER's gate at main ae0afe76, shrunk). The filter restates no binding: `&>` has no commutator (pg_operator oprcom 0), so match_opclause_to_indexcol takes it only with the indexed column at its left, as `&<` holds range_40 (indxpath.c); Law 2 reads each conjunct at the row whose column it judges (test/support/advice.ts heldOperator)",
				since: "2026-12-08"
			},
			{
				token: ReplayToken(
					"test/pg/physical/serving.test.ts#everyRequestAGeneratedWorkloadPlansIsServedAndEveryIndexItCreatesIsNeeded:-:0.4.0.1.0.1.0.1.0.1.0.1.0.1.0.1.2.1.0.1.0.1.0.1.0.1.0.0.1.0.0.1.2.1.0.0.1.0.1.0.1.0.1.0.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.0.0.0.0.1.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"Rel0x0 read at its key, `Bool = 0` in one arm of a UNION and `Bool = 1` in the other, each crossed with the rows of a relation parameter's unnest and anti-joined to Rel0x0 again at the parameter's Bool: each arm's Index Scan of its key reaches one row, which its Nested Loop's Join Filter re-checks at the parameter's fixed0 and range40 (`fixed_0 = r4.c6 AND range_40 = r4.c7`), and Law 2 read those equalities as a binding of a stored read lost to a plain join, where a probe of the read for each parameter row would descend once a row (sql/plan.ts IndexSearch `keyed`, lane S-LOWER's case).",
				since: "2026-12-08"
			}
		],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\t\titems: dummy ? [] : [item]\n",
				replacement: "\t\t\titems: [item]\n",
				why: "An arm its own conditions prove empty is a member of its set operation's append relation again: read 1's union of two arms each at two unequal codes, each read WHERE false beside its placeholders, carries NO_GATHER(r4) and NO_GATHER(r8), which PostgreSQL plans no read of (Law 1, the kept case of a union every arm of which is empty at its parameters)."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\tconst text = this.#derivedText(query)\n",
				replacement: "\t\tconst text = query\n",
				why: "A derived table is bound by its query before its arms are judged: read 0's union of two empty arms states its first arm alone, yet its reader takes it for an append relation, and NO_GATHER(r5) is matched in none of its statements (Law 3, the kept case of an all-empty union over the closed Bool)."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: '\tq.body.kind === "select" && clauseFree(q)\n',
				replacement: '\tq.body.kind === "select" && false\n',
				why: "A query in parentheses of no clause is no query PostgreSQL pulls up to the fence: read 0's derived table, its union's one arm `((SELECT … WHERE false))`, is bound as a level of its own unfenced, PostgreSQL pulls it up through the parentheses, and NO_GATHER(r5) is matched in none of its statements (Law 3, the kept case of an all-empty union over the closed Bool)."
			},
			{
				file: "test/support/oracle/public/generate.ts",
				original: "\t\tthis.#vars = vars\n",
				replacement: "\t\tthis.#vars = { next: 0 }\n",
				why: "Each read mints its variables from 0 again: read 1's int4 p1_0, compared with its own v5, takes the home of read 0's v5, a float8, and its codec refuses the stored value (integerType) (the kept case of p1_0's home across an import)."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\t\t\t\t\t: this.#armed(table, written, stated, enclosingIn(here), shaping)\n",
				replacement: "\t\t\t\t\t\t: undefined\n",
				why: "An OR is never read by its arms: Rel0x0 read at `r.or([r.eq(v0, 0), r.eq(v3, 0d)])` is a Seq Scan of 128 pages, past its 6 (the kept case of the OR of two equalities)."
			},
			{
				file: "test/support/wire.ts",
				original: '\ttypeof param === "string" ? param : arrayInputText(param)\n',
				replacement: "\ttextOfParam(param)\n",
				why: "A binary parameter has no text again, as at main 4a43a7ad: Rel0x0's read through a relation parameter over its text key binds a binary text[], and the page law's EXPLAIN EXECUTE, whose arguments are literal texts, throws reading it."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\tif (!empty) {\n\t\t\tthis.#level(name, bound, frame.where, antis)\n",
				replacement: "\t\tif (true) {\n\t\t\tthis.#level(name, bound, frame.where, antis)\n",
				why: "A contradictory whole read keeps its scan: Rel0x0 read at `Bool = 0 AND Bool <> 0` prints `WHERE false` but its plan still names the table's scan, advised though PostgreSQL plans a Result and no scan (Laws 1 and 3)."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\t\t\t(contradictoryClass(where, prover) ||\n",
				replacement: "\t\t\t\t(false ||\n",
				why: "A contradictory class is kept: Rel0x0's arm of `Bool = 1 AND Bool = 0` stays its UNION's, whose scans PostgreSQL plans none of, the advice naming them failed and each read scanned 0 times (Laws 1 and 3)."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\t\t\t\t\t? pointSplit(pointed.kept, pointed.column, excluded, written)\n",
				replacement: "\t\t\t\t\t\t? undefined\n",
				why: "A read excluding a point of its range is one scan, the `<>` in its filter: DateSubtract's B1, bound by its range in the index condition, is read again in the filter (Law 2), each entry at the point read and discarded."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					'\t\t\t\teq: bindings.filter(\n\t\t\t\t\t(b) => b.op === "=" && table.columns.get(b.column)?.column.kind !== "computed"\n\t\t\t\t),\n',
				replacement:
					'\t\t\t\teq: bindings.filter((b) => table.columns.get(b.column)?.column.kind !== "computed"),\n',
				why: "A range's read binds a membership through its GiST index, which searches no array: TimestampSortsupport's ToBin read at its Allen relation bound `anyrange_in IN (Green, Green)` as an index condition of the GiST index of (bool, anyrange_in), where PostgreSQL read it in the Index Only Scan's filter (Law 2, the kept case of its ToBin attachment)."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\t\t\t\treturn predicate === undefined || key === undefined\n",
				replacement: "\t\t\t\t\treturn true\n",
				why: "A whole read of its row's own condition reads every row: Rel0x0 read at `r.pointIn(Bool, range40)` is a Seq Scan of 167 pages, past the 14 of a keyed read by its own conditions (the kept case of its pointIn, every pg_class state)."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\t\t(rowCondition(c, alias) || derivedEquality(c, alias, classes)) &&\n",
				replacement: "\t\t\t(rowFunction(c, alias) || derivedEquality(c, alias, classes)) &&\n",
				why: "An equality of a row's own columns in a class of a parameter is no predicate PostgreSQL proves: DatetimePl's membership lookup binds `bool = $n` beside `bool = jsonb_insert`, whose partial B-tree at `bool = jsonb_insert` PostgreSQL never planned its probe through, holding the class of bool, jsonb_insert and the parameter as `bool = $n` and `jsonb_insert = $n` alone (the kept case of Overlaps' JsonbPretty, which draws DatetimePl, every pg_class state)."
			},
			{
				file: "test/pg/physical/page-law.ts",
				original: "\tLimit: takes,\n",
				replacement: "\tLimit: lazily,\n",
				why: "A take's scan is a whole read: Rel0x0's `ORDER BY Bool LIMIT 1` through its key's index reads 2 pages, past its one-page heap (the kept case of its take, every pg_class state)."
			},
			{
				file: "test/pg/physical/page-law.ts",
				original: "\tUnique: lazily,\n",
				replacement: "\tUnique: through,\n",
				why: "A DISTINCT take's scan is a whole read: Rel0x0's `SELECT DISTINCT tick_0 … LIMIT 3` through tick_0's B-tree reads 157 pages under its Unique, past its 109-page heap (the kept case of its DISTINCT take, every pg_class state)."
			},
			{
				file: "test/pg/physical/page-law.ts",
				original: "\tfiltersOwnRow(n) ||\n",
				replacement: "\tOption.isSome(n.filter) ||\n",
				why: "A filter that runs only a SubPlan conditions the scan's own row again: Rel0x0's anti-join against Rel1x0, a Seq Scan filtered by `NOT EXISTS(SubPlan exists_1)`, reads its 109 pages, past the 4 of a keyed read by its own conditions (the kept case of its anti-join, every pg_class state)."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\t\t\tentriesOf(c.from).every((e) => plannedBeneath(e.source)) &&\n",
				replacement: '\t\t\t\tentriesOf(c.from).every((e) => e.source.kind === "table") &&\n',
				why: "A top level that reads a derived table is never folded empty: B1's take of two matches on one Box, its read of b_1 conditioned `tick_0 = -9007199254740993 AND tick_0 = 0`, which PostgreSQL plans as a Result of a false one-time filter, carries INDEX_SCAN of b_1's B-tree of (bool, tick_0, box), which failed, the read scanned 0 times (Laws 1 and 3, the kept case of B1's take of two matches on one key, every table skewed, never vacuumed, counted empty, analyzed and large)."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\tconst gated = points.filter((p) => gates(b, p, alias, elements))\n",
				replacement: "\tconst gated = points.filter(() => false)\n",
				why: "No binding gates a point: Task_2_Note's read at `halfvec_negative_inner_product IN (0, 0)` beside `halfvec_negative_inner_product <> $8` binds the membership in its Index Scan's condition and reads the `<>` in its filter, the bound column read again at each entry the index finds (Law 2, the kept case of its gated membership, every table skewed, never vacuumed, counted empty, analyzed and large)."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\tvisitLevelExpr(e, (x) => {\n\t\tconst stated: ReadonlyArray<Expr> =\n",
				replacement:
					"\t;((at: Expr, f: (x: Expr) => void) => visitExpr(at, { ...inertVisitor, expr: f }))(e, (x) => {\n\t\tconst stated: ReadonlyArray<Expr> =\n",
				why: "A sub-link's correlation joins its reader's classes: Rel0x0 read at `Bool = fixed0` beside a NOT EXISTS correlated at its Bool asks no partial index at `bool = fixed_0` and reads its 187 pages by a Seq Scan, past the 4 of a keyed read by its own conditions (the kept case of its NOT EXISTS, every table skewed, never vacuumed, counted empty, analyzed and large)."
			},
			{
				file: "packages/engine/src/sql/build.ts",
				original:
					"\tatPoints(expr, [low, ...distinctConjuncts([low, high], opaque).slice(1)], () => ({\n",
				replacement: "\tatPoints(expr, [low, high], () => ({\n",
				why: "A BETWEEN's bounds are two points even where they are one expression, so it is printed as written, a range of one point: Rel0x0 read at `field_0 BETWEEN 0 AND 0` beside `field_0 = 0 OR field_1 = 0` binds field_0 as a range, the disjunction no binding's, and reads field_0 again in its filter at each row its Index Scan finds (Law 2)."
			},
			{
				file: "test/support/advice.ts",
				original: '\t\tcase "not":\n\t\t\treturn isColumn(ungrouped(e.argument))\n',
				replacement: '\t\tcase "not":\n\t\t\treturn true\n',
				why: "A NOT is read as a conjunct an index could hold, whatever it negates: mask 3358's `&&` arm, PathNpoints read per row of PgGetSequenceData through its GiST index of range_80, `range_80 && c` its index condition and `NOT (range_80 &< c)` its filter, the NOT no index takes, is read as binding range_80 and reading it again in its filter (Law 2, the kept case of mask 3358's arms)."
			},
			{
				file: "test/support/advice.ts",
				original: "right && !uncommuted.includes(top.name)",
				replacement: "right",
				why: "An operator with no commutator is read as one an index could hold with the row's column at its right: mask 7627's `<@` arm, BRIN_BLOOM_CONSISTENT_2 read through its GiST index of range_40, `range_40 <@ c` its index condition and `c &> range_40` its filter, the recheck no index takes, is read as binding range_40 and reading it again in its filter (Law 2, the kept case of mask 7627's arms)."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					"\t\tconst fixes = levelFixes(\n\t\t\tinner.map((t) => t.entry),\n\t\t\t[...where, ...inner.flatMap((t) => t.on)],\n\t\t\tfree,\n\t\t\ttyping\n\t\t)\n",
				replacement: "\t\tconst fixes: Fixes = new Map()\n",
				why: "No condition is read at the value its binding fixes: Rel0x0 read at its key `Bool = 0` beside `range40 @> Bool` reads `range_40 @> bool` again in its Index Scan's filter at each row its key found, bool bound and read twice (the kept case of ff54)."
			},
			{
				file: "test/pg/physical/serving.ts",
				original: `\t\t\t? {\n\t\t\t\t\tname: \`(\${printExpr(term.expr)})\`,\n\t\t\t\t\tsql: \`(\${printExpr(term.expr)})\`,\n\t\t\t\t\treads: Arr.map(term.reads, installed)\n\t\t\t\t}\n`,
				replacement: "\t\t\t? ofColumn(installed(term.reads[0]!))\n",
				why: "A probe states a computed key as the bare column it reads: mask 43's three key arms ask Btrecordcmp's B-trees of (lower(range_80), upper(range_80)), (upper(range_80), lower(range_80)) and upper(range_80), and each probe, conditioned on range_80 itself, is planned through another index or a Bitmap Heap Scan, never the B-tree it resolves to (the kept case of mask 43's key arms)."
			},
			{
				file: "test/pg/physical/page-law.ts",
				original: "AND a.amname = 'gist'\",\n",
				replacement: 'AND false",\n',
				why: "A relation's GiST indexes read as none, each search of one keyed by the rows it returns, as a B-tree's: mask 3358's `&&` arm and `@>` arm, each an Index Only Scan of PathNpoints' GiST index of range_80 whose filter removes its 423 candidates, read 283 pages past the 12 of their 0 rows (the kept case of mask 3358's arms)."
			},
			{
				file: "test/support/advice.ts",
				original: "(CASE WHEN root = 0 THEN 2 ELSE level + 1 END)::text",
				replacement: "(level + 1)::text",
				why: "A rootless B-tree's descent read as its root level's one page: Rel0x0's arm through its partial B-tree at `tick_0 < 0`, which holds no entry, is refused as reading 2 pages past 1 (the kept case of the union's empty arm)."
			},
			{
				file: "test/support/advice.ts",
				original: "names(n.joined, shown, column) && !pairedByDesign(n).has(read.target)",
				replacement: "names(n.joined, shown, column)",
				why: "A column a read inside an item the plan derives whole binds is a binding lost wherever the hash pairing the item with its parents names it: read 0's child of A and PathLength, derived whole and hashed, its DISTINCT outputs PATH_LENGTH.bool, fixed_0 and range_80 in the Hash Join's condition, fails Law 2, though its set-join check reads the same join as the item's pairing by design (the kept case of the derived child's hash)."
			}
		]
	})

/**
 * Every drawn request is served, and every index the engine creates for them is needed, in every pg_class state, each
 * case installing the drawn suite's schema with its requests on its own substrate (Substrate.fresh).
 *
 * Its pre-conversion budget: runs 16, coverage cases 16 (test/pg/physical/serving.test.ts at fa10bca50).
 */
export const everyDrawnRequestIsServedAndEveryIndexTheEngineCreatesForThemIsNeeded =
	property.explore(requestSketchGen, {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: [
			"equality probe served",
			"range probe served",
			"ordered probe served",
			"overlap probe served",
			"served by a created index",
			"served by a key or enforcement index",
			"a GiST index serving a B-tree request",
			"a created index needed",
			"a range predicate on during alone"
		] satisfies ReadonlyArray<Reached<RequestFeature>>,
		check:
			({ substrate }, c: Case<RequestFeature>) =>
			(sketch) =>
				Effect.provideServiceEffect(
					Effect.scoped(requestCase(sketch, c.note)),
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				),
		oracle: {
			kind: "postgresql",
			name: "PostgreSQL 19's plans of each drawn request's probe through the index it resolves to, under the advice that plan prints, in every pg_class state: its generated advice, feedback, index conditions and buffers; every created index needed"
		},
		budget: { floor: 4, steered: 16 },
		show: Formatter.format,
		kept: [
			{
				token: ReplayToken(
					"test/pg/physical/serving.test.ts#everyDrawnRequestIsServedAndEveryIndexTheEngineCreatesForThemIsNeeded:-:0.2.0.2.0.0.1.1.0.4.0.2.1.0.1.0.0.4"
				),
				reason:
					"a range on Shift's worker then standby, planned on Shift's GiST key, beside a range on standby then worker, through whose B-tree PostgreSQL reads the first by a skip scan over standby, a boolean, in 2 descents and fewer buffers than the GiST key alone reads: an index PostgreSQL chose by its cost is held to the descents its closed keys allow, not to the engine's claim (serving.ts descentsUnder). Filled at its derived 26,491 rows (the GiST key 66.2 rows a page at the load), PostgreSQL reads the first through the GiST key and the second through its own B-tree (measured 2026-11-23)",
				since: "2026-11-14"
			},
			{
				token: ReplayToken(
					"test/pg/physical/serving.test.ts#everyDrawnRequestIsServedAndEveryIndexTheEngineCreatesForThemIsNeeded:-:0.2.0.0.1.0.1.2.0.1.0.0.2.0.1.1.0.4"
				),
				reason: "an equality pair on (account, created) beside a range on created then account",
				since: "2026-10-29"
			},
			{
				token: ReplayToken(
					"test/pg/physical/serving.test.ts#everyDrawnRequestIsServedAndEveryIndexTheEngineCreatesForThemIsNeeded:-:0.1.0.2.0.0.1.1.0.4"
				),
				reason:
					"a range on Shift's worker after its standby, a boolean, which Shift's GiST index holds in that order and places by worker, so that its scan reads the range across every value of standby, and a B-tree serves it",
				since: "2026-11-10"
			},
			{
				token: ReplayToken(
					"test/pg/physical/serving.test.ts#everyDrawnRequestIsServedAndEveryIndexTheEngineCreatesForThemIsNeeded:-:0.2.1.2.0.0.0.0.2.0.0.0.4"
				),
				reason:
					"a law probe and a range on Shift's standby alone, a boolean, which Shift's GiST index leads with and places by worker, so that its scan reads every entry, and a B-tree serves both. Filled at 13,246 rows, derived from the GiST key's 66.2 rows a page at the load, the range ranges 0.93 of a page of it and still reads the key; stood up again at 14,217 it takes the B-tree on standby (measured 2026-11-23)",
				since: "2026-11-10"
			},
			{
				token: ReplayToken(
					"test/pg/physical/serving.test.ts#everyDrawnRequestIsServedAndEveryIndexTheEngineCreatesForThemIsNeeded:-:0.2.0.2.1.0.0.1.0.2.1.0.0.4"
				),
				reason:
					"an equality lookup and a range on Shift's worker alone, which Shift's GiST index holds after its standby, a boolean, unbound, so that its scan descends once per value of standby, and a B-tree serves both",
				since: "2026-11-10"
			},
			{
				token: ReplayToken(
					"test/pg/physical/serving.test.ts#everyDrawnRequestIsServedAndEveryIndexTheEngineCreatesForThemIsNeeded:-:1.1.0.3.0.0.1.1.0.4"
				),
				reason:
					"a range on Rota's worker after its shade, a closed id of 5 handles, which Rota's GiST index holds in that order and places by worker, so that its scan reads the range across every value of shade, and a B-tree serves it",
				since: "2026-11-10"
			},
			{
				token: ReplayToken(
					"test/pg/physical/serving.test.ts#everyDrawnRequestIsServedAndEveryIndexTheEngineCreatesForThemIsNeeded:-:1.2.1.3.0.0.0.0.3.0.0.0.4"
				),
				reason:
					"a law probe and a range on Rota's shade alone, a closed id of 5 handles, which Rota's GiST index leads with and places by worker, so that its scan reads every entry, and a B-tree serves both",
				since: "2026-11-10"
			},
			{
				token: ReplayToken(
					"test/pg/physical/serving.test.ts#everyDrawnRequestIsServedAndEveryIndexTheEngineCreatesForThemIsNeeded:-:1.2.0.3.1.0.0.1.0.3.1.0.0.4"
				),
				reason:
					"an equality lookup and a range on Rota's worker alone, which Rota's GiST index holds after its shade, a closed id of 5 handles, unbound, so that its scan descends once per value of shade, and a B-tree serves both",
				since: "2026-11-10"
			},
			{
				token: ReplayToken(
					"test/pg/physical/serving.test.ts#everyDrawnRequestIsServedAndEveryIndexTheEngineCreatesForThemIsNeeded:-:4.1.0.3.0.0.1.1.0.4"
				),
				reason:
					"a range on Rota's worker after its shade, a closed id of 8 handles, which Rota's GiST index holds in that order and places by worker, so that its scan reads the range across every value of shade, and a B-tree serves it",
				since: "2026-11-10"
			},
			{
				token: ReplayToken(
					"test/pg/physical/serving.test.ts#everyDrawnRequestIsServedAndEveryIndexTheEngineCreatesForThemIsNeeded:-:4.2.1.3.0.0.0.0.3.0.0.0.4"
				),
				reason:
					"a law probe and a range on Rota's shade alone, a closed id of 8 handles, which Rota's GiST index leads with and places by worker, so that its scan reads every entry, and a B-tree serves both",
				since: "2026-11-10"
			},
			{
				token: ReplayToken(
					"test/pg/physical/serving.test.ts#everyDrawnRequestIsServedAndEveryIndexTheEngineCreatesForThemIsNeeded:-:4.2.0.3.1.0.0.1.0.3.1.0.0.4"
				),
				reason:
					"an equality lookup and a range on Rota's worker alone, which Rota's GiST index holds after its shade, a closed id of 8 handles, unbound, so that its scan descends once per value of shade, and a B-tree serves both",
				since: "2026-11-10"
			}
		],
		kills: [
			{
				file: "packages/engine/src/physical/indexes/coverage.ts",
				original: "\tconst host = hostIn(hosts, covered.value, needs)\n",
				replacement:
					"\tconst host = hosts.byRelation.get(relation)?.at(-1) ?? hostIn(hosts, covered.value, needs)\n",
				why: "Every request of a relation resolved to its last index, a sibling of the one that serves it: the probe held to it binds a column it conditions outside the index condition, or descends past its rows, or sorts above an index that does not order it (Law 2, the budget)."
			},
			{
				file: "packages/engine/src/physical/indexes/engine.ts",
				original: "\t\t\t\tif (chainedOf(entry) !== undefined || land(entry)) {\n",
				replacement: "\t\t\t\tif (chainedOf(entry) !== undefined) {\n",
				why: "An index created for every request no chain holds, one an index already serves among them: the request still lands on the index that served it, and the one created for it serves nothing, which the judgment finds not needed."
			}
		]
	})
