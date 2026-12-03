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
 * Two populations, each installed by the fresh-install compiler, loaded at volume (serving.ts volumeRows) and stood in
 * each pg_class state in a transaction rolled back after it (never vacuumed, counted empty, analyzed, skewed, large):
 *
 * - Generated workloads. A program of the public-boundary generator (test/support/oracle/public) is a schema and its
 *   reads; its reads are the workload of its full world's login, installed as `grizzle generate` drafts it, every read
 *   as a served Db of the world reads it and every routine of the installation held to the plan laws, each of no
 *   parameter to its budget, and every request its bound plans and its laws asked held served. Every field of a
 *   relation's keys holds the series itself, so keys stay distinct, and every other field the series spread over 141
 *   values, so one field alone selects about 140 rows and two select about one: a scan of an index whose lead the probe
 *   leaves unbound is told from one that serves it. A workload whose access path PostgreSQL could not index (an
 *   unbounded text or numeric key) is refused as UnrepresentableKey, a named outcome. Its kept cases, each a failure
 *   report the index engine's fix closed (physical/indexes/engine.ts), are recorded beside the space
 *   (workloadRegressions) and replayed by their tokens with the draws their cases resolved them by, each reason the
 *   finding as the judge of its day read it.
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
					"an equality lookup on SpgTextLeafConsistent's Name, planned on its primary key, beside a range predicate on (Name, tick0, Bool) whose GiST index leads with tick0 for a range predicate on (tick0, Bool) that another GiST index serves, one its order answers to (PlannedIndex answers): PostgreSQL sweeps it for the lookup, which no order of it serves beside them. And an attachment reads three of its occurrences, two at the parent's Bool: the second's bool, equated with the first's, which the enclosing level's value fixes, was the Join Filter of the two probes, the first's bound bool read again (Law 2, v2@r25.bool, every pg_class state); a column its level fixes is that value in the level's other equalities (sql/bind.ts fixedThrough), so the second probe reads its bool at the value",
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
					"a range read beside a membership on the GiST index both bind: TimestampSortsupport keyed (Order, Hashoidvectorextended), Bool a range4 and AnyrangeIn a closed handle, its nested attachment ToBin reading a second occurrence at `r.in(AnyrangeIn, [Green, Green])` beside `r.allen(Bool, before, <the first occurrence's Bool>)`, a range the level fixes, on the GiST index of (Bool, AnyrangeIn) its requests create: the read binds its Allen relation through that index and its membership as its filter, since GiST searches no array (sql/bind.ts classified `allen`, its equalities alone). Re-derived from the kill after the kept case of Overlaps' JsonbPretty no longer drew it: the property's own space drawn under 3,000 seeded choosers at 82b56871 (source.ts randomChooser of random.ts wordsOf 1 to 3,000), the binder instrumented at that equality filter, reached a non-equality binding beside an Allen read in this one case, seed 643 (TC21, 2026-12-01)",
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
					"an array attachment of Rel1x0 at `{ Bool: p.column0, field0: p.column0 }`, both its float8 fields its parent's field0, read whole at its row's own condition `bool = field_0` through the partial B-tree of its key at that predicate, its rows hashed against the parent's DISTINCT field0: its Index Scan read 1 page of the partial index, which no row of the skewed table enters, past the 0 the page law held it to, with every table skewed, never vacuumed, analyzed and large (on the rotating stream at seed 0x3a028e3f; main 4a43a7ad, which builds no such index, reads it by a Seq Scan of 109 pages, past 4). The plan prints no condition of the scan, the planner dropping the `bool = field_0` its index's predicate implies (createplan.c create_indexscan_plan), so the law keyed it by its Hash Join alone, whose other input it never read, the hash table empty. A scan through a partial index is conditioned by its predicate, a keyed read by its own conditions (test/pg/physical/page-law.ts conditioned, RelationPages `partial`)",
				since: "2026-12-03"
			},
			{
				token: ReplayToken(
					"test/pg/physical/serving.test.ts#everyRequestAGeneratedWorkloadPlansIsServedAndEveryIndexItCreatesIsNeeded:-:0.4.1.0.1.0.1.0.1.0.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.2.0.1.0.0.1.0.1.0.1.0.0.1.0.1.0.1.0.1.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.mh4.0.0.0.1.2.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.pa8.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"Rel0x0 keyed by a text field, read through a relation parameter over its key, which its statement binds as a binary text[] (codec/bytea.ts textArray): the page law runs the read by EXPLAIN EXECUTE, whose arguments are literal texts, so the harness threw reading the parameter's text before any plan was read (on the rotating stream at seed 0x2b9eb23f, at main 4a43a7ad alike). A binary parameter now goes as the array literal PostgreSQL's input function reads into the same array (test/support/wire.ts paramInputText)",
				since: "2026-12-03"
			}
		],
		kills: [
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
				original: "\t\t\t\t(contradictoryClass(where) ||\n",
				replacement: "\t\t\t\t(false ||\n",
				why: "A contradictory class is kept: Rel0x0's arm of `Bool = 1 AND Bool = 0` stays its UNION's, whose scans PostgreSQL plans none of, the advice naming them failed and each read scanned 0 times (Laws 1 and 3)."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: '\t\tif (shaping.kind === "range" && isNonEmpty(excluded)) {\n',
				replacement: "\t\tif (false) {\n",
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
				original:
					"\tArr.some(searchers(n), (s) => Option.exists(s.index, (i) => partial.has(i)))\n",
				replacement:
					"\tArr.some(searchers(n), (s) => Option.exists(s.index, (i) => partial.has(i.toUpperCase())))\n",
				why: "A scan through a partial index conditions nothing the plan prints: Rel1x0's whole read at `bool = field_0` through its partial B-tree reads 1 page, past the 0 of its Hash Join's keying (the kept case of its attachment, every table skewed, never vacuumed, analyzed and large)."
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
				original: "\tconst host = hostIn(hosts, covered.value)\n",
				replacement:
					"\tconst host = hosts.byRelation.get(relation)?.at(-1) ?? hostIn(hosts, covered.value)\n",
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
