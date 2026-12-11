import { ReplayToken } from "@bjornpagen/testing/property"
import { domainRefusing, focus, installs, required } from "#test/pg/world-model/rules.fixtures.ts"
import { witnessesShowTheirOwn } from "#test/support/worlds/drive/acting.ts"
import {
	dbSession,
	drawnRealities,
	leadsOf,
	programProperty
} from "#test/support/worlds/drive/suite.ts"

/** The worlds model: rules: every law family meets writes through partial worlds, and range-keyed and pure-set entries write as the model says. */
export const rules = programProperty({
	installs,
	focus,
	steps: 10,
	required,
	realities: drawnRealities,
	lead: leadsOf(dbSession(required), domainRefusing),
	check: witnessesShowTheirOwn,
	kept: [
		{
			token: ReplayToken(
				"test/pg/world-model/rules.test.ts#rules:-:1.5.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.5.1.9.2f.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
			),
			reason:
				"the Rooms world view read by alphaRead5 (full suite at bb9cdb3e, rotating seed 0x9e4fa452, case 1265): its body bound again under the reader's restrictions minted 3 names, its installation 2, since 47f3ccec: a restriction's range made one of the body's reads a probe its own conditions never made; a probe is now decided by the read's own conditions alone (sql/bind.ts tableEntry ownRange)",
			since: "2026-12-09"
		},
		{
			token: ReplayToken(
				"test/pg/world-model/rules.test.ts#rules:-:0.0.3.1.4.4.0.3.0.1.0.2.1.0.0.0.0.0.0.0.0.1.0.1.2.8.0.1.0.0.0.0.0.3.0.3.0.1.0.0.0.d.0.0.0.0.0.1.0.0.0.0.0.0.0.4.0.3.0.7.0.2.0.1.0.3.0.9.0.1.0.0.0.0.0.0.0.e.0.1.0.0.0.0.0.0.0.b.0.0.0.0.0.0.0.2.0.3.0.0.0.1.0.1.0.1.0.1.0.3.0.0.0.3.0.2.0.1.0.1.0.0.0.1.0.3.0.0.0.3.0.3.0.1.0.0.0.1.0.2.0.0.0.0.0.1.0.2.0.1.0.0.0.1.0.0.0.0.0.1.0.2.0.1.0.1.0.1.0.1.0.2.0.0.0.0.0.1.0.0.0.0.0.1.0.0.0.1f.0.2.0.y.0.l.0.1.0.5.0.1r.0.0.0.0.0.0.0.1.0.3.0.4.0.0.0.0.0.0.0.2.0.0.0.1.0.0.0.1.0.1.0.0.0.4.0.u.0.0.0.0.0.1.0.2.0.0.0.10.0.0.0.0.0.1.0.0.0.f.0.1.0.1r.0.0.0.0.0.0.0.2.0.0.0.5.0.1.0.1.0.a.0.1.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
			),
			reason:
				"TEST_SEED=0xde1b2d29 as drawn (RULES-RANGE-PK-HOST): one apply of two strata, a Talk insert whose key on event breaks against a stored row, then inserts of Opening at one room with hours [0,2) and [0,3); grizzle's host normalization refuses the second stratum's overlapping pair on Opening's range primary key, (room, hours) WITHOUT OVERLAPS, before any SQL is sent (write/normalize/normalize.ts hostPaired, since 7e9a6aa0), and the model compared a range primary key by equal values, found no host refusal, and wanted the first stratum's Talk refusal; the model's host check now asks every key by its values and then every range key, primary or candidate, by collision, in normalize.ts's order (firstConflict)",
			since: "2026-12-05"
		},
		{
			token: ReplayToken(
				"test/pg/world-model/rules.test.ts#rules:-:0.0.3.1.4.4.0.3.0.1.0.2.1.0.0.0.0.0.0.0.0.1.0.1.2.8.0.1.0.0.0.0.0.3.0.3.0.1.0.0.0.d.0.0.0.0.0.1.0.0.0.0.0.0.0.4.0.3.0.7.0.2.0.1.0.3.0.9.0.1.0.0.0.0.0.0.0.e.0.1.0.0.0.0.0.0.0.b.0.0.0.0.0.0.0.2.0.3.0.0.0.1.0.1.0.1.0.1.0.3.0.0.0.3.0.2.0.1.0.1.0.0.0.1.0.3.0.0.0.3.0.3.0.1.0.1.0.2.0.0.0.0.0.1.0.2.0.1.0.0.0.1.0.0.0.0.0.1.0.2.0.1.0.1.0.1.0.1.0.2.0.0.0.0.0.0.0.5.0.0.0.0.0.1.0.1.0.2.0.1.0.3.0.0.0.1.0.2.0.0.0.0.0.0.0.2.0.0.0.1.0.0.0.1.0.1.0.0.0.4.0.u.0.0.0.0.0.1.0.2.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
			),
			reason:
				"the same seed's shrink, its 217th case failing in the run (toolchain 881b22a3's best so far): the same pair of Opening's additions refused by its range primary key before the Talk statement runs, at step 8",
			since: "2026-12-05"
		},
		{
			token: ReplayToken(
				"test/pg/world-model/rules.test.ts#rules:-:0.0.1.0.0.3.2.8.0.0.0.2.0.0.0.0.0.2.0.0.0.5.1.5.0.4.3.1.0.0.0.3.0.0.0.1.0.1.0.0.0.6.0.0.0.3.0.c.0.0.0.1.0.0.0.9.0.2.0.0.0.0.0.0.0.1.0.1.0.1.0.1.0.1.0.1.0.0.0.2.0.3.0.0.0.0.0.1.0.0.0.1.0.1.0.2.0.1.0.0.0.0.0.1.0.2.0.0.0.0.0.1.0.1.0.0.0.h.0.0.0.0.0.3.0.2.0.n.0.1.0.l.0.1.0.0.0.1.0.0.0.1j.0.1.0.14.0.1.0.0.0.1.0.1.0.6.0.0.0.0.0.2.0.0.0.0.0.j.0.2.0.8.0.1f.0.1.0.1.0.1.0.1.0.5.0.2.0.c.0.1p.0.0.0.1.0.1.0.1.0.1.0.2.0.z.0.0.0.1.0.1.0.0.0.2.0.1.0.j.0.0.0.0.0.2.0.0.0.0.0.1.0.1.0.c.0.0.0.0.0.1.0.0.0.4.0.p.0.2.0.13.0.q.0.0.0.0.0.5.0.f.0.1.0.1h.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
			),
			reason:
				"TEST_SEED=0xde1b2d29 as drawn past RULES-RANGE-PK-HOST (RULES-RANGE-PUT-SIDES): one apply whose second stratum deletes Opening's fact at one room and hours [4,5) and puts the same fact, its read-backs reading Room and Opening; Opening is a pure set keyed by a range, (room, hours) WITHOUT OVERLAPS, so its put has a displacing deletion (write/put/choose.ts differingOf: an occupant at the key may differ in its range), the stratum's removed side of Opening is two statements', and grizzle refuses the ChangeSet at compile (ReadBackCrossesStatements), where the model counted a pure set's put as an addition alone and wanted it accepted",
			since: "2026-12-05"
		},
		{
			token: ReplayToken(
				"test/pg/world-model/rules.test.ts#rules:-:0.0.1.0.0.3.2.8.0.0.0.2.0.0.0.0.0.2.0.0.0.5.1.5.0.4.3.1.0.0.0.3.0.0.0.1.0.1.0.0.0.6.0.0.0.3.0.c.0.0.0.1.0.0.0.9.0.2.0.0.0.0.0.0.0.1.0.1.0.1.0.1.0.1.0.1.0.0.0.2.0.3.0.0.0.0.0.1.0.0.0.1.0.1.0.2.0.1.0.0.0.0.0.1.0.2.0.0.0.0.0.1.0.1.0.0.0.h.0.0.0.0.0.3.0.2.0.n.0.1.0.l.0.1.0.0.0.1.0.0.0.1j.0.1.0.14.0.1.0.0.0.1.0.1.0.6.0.0.0.0.0.2.0.0.0.0.0.j.0.2.0.8.0.1f.0.1.0.1.0.1.0.1.0.5.0.2.0.c.0.1p.0.0.0.1.0.1.0.1.0.1.0.2.0.z.0.0.0.1.0.1.0.0.0.2.0.1.0.j.0.0.0.0.0.2.0.0.0.0.0.1.0.1.0.c.0.0.0.0.0.1.0.0.0.4.0.p.0.2.0.13.0.q.0.0.0.0.0.5.0.f.0.1.0.1h.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
			),
			reason:
				"the same seed's shrink, its 21st case failing in the run (toolchain 881b22a3's best so far, the shrink stopped there): the same put and deletion of one Opening fact in one stratum, refused at compile by the crossing of Opening's removed side",
			since: "2026-12-05"
		},
		{
			token: ReplayToken(
				"test/pg/world-model/rules.test.ts#rules:-:0.0.0.0.0.0.0.4.0.0.0.0.0.0.1.1.0.0.0.0.0.0.0.0.1.0.1.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.4.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.4.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.1.0.8.0.3.0.0.0.0.0.9.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
			),
			reason:
				"S-ISO's run at main 77e014cf (handoff/rules-merge-delete-22P02.tok, partly shrunk): a direct writer's MERGE deleting Event at one key no stored row holds, beside another Event row, under claims a read of which refuses (22P02) and a row security that reads them; its plan probes Event's key index, judges no row and reads no claim, so the world answers ok, where the model judged a MERGE by every row of its relation and allowed only the refusal (model/session/direct.ts scanned, MERGE-DELETE-JUDGES)",
			since: "2026-12-08"
		},
		{
			token: ReplayToken(
				"test/pg/world-model/rules.test.ts#rules:fd80.d:0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
			),
			reason:
				"the hunt for normalize.ts's kill (TEST_SEED=101 with conflictOf naming the stated relation, at d339dead5 with RUN-DECISIONS; the floor stream seed 0x2e96c4dd, case 21, shrunk in 2926 candidates): one step, an apply through the query entry MyBooking over Booking, two of whose facts meet at a key of Booking, which grizzle's host normalization refuses as a key conflict on Booking's table before any SQL is sent (write/normalize.ts conflictOf); through an entry the facts are stated in MyBooking and keyed in Booking, which a whole entry's write never tells apart",
			since: "2026-12-08"
		},
		{
			token: ReplayToken(
				"test/pg/world-model/rules.test.ts#rules:-:1.o.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.3.0.0.0.0.1.0.0.1.0.0.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
			),
			reason:
				"Rooms installed: installation statement 98 held a MATERIALIZED CTE in a query that reads r2, the row of a correlated EXISTS around it, which the structural audit refuses (the full suite's red at 8f926915, rotating 0x656e3b84, case 1172; first bad e382cdb7). A membership's statement stands in its caller's EXISTS and a query inside a sub-link opens no WITH of its own (context.ts rootSublinkDepth, CteHolding)",
			since: "2026-12-11"
		}
	],
	kills: [
		{
			file: "packages/engine/src/write/frontend/compile.ts",
			original:
				'\t\t\t\t\t\t\tstated:\n\t\t\t\t\t\t\t\treads.kind === "slot"\n\t\t\t\t\t\t\t\t\t? { kind: "slot", slot: reads.slot.slot }\n\t\t\t\t\t\t\t\t\t: { kind: "described" }\n',
			replacement: '\t\t\t\t\t\t\tstated: { kind: "described" }\n',
			why: "A query entry's action judged as a described one, the facts its slot states unheld, as every entry's action was from 00d94101: an entry whose filter is none has no precheck (4199d123), so a row check's or a domain's refusal of a fact written through it is raised by its write statement, which the host judged over no fact, and names no witness: the keeper's Rooms, over Room, never shows the submitted key of a room whose seats break Seated or Seats, and law:check:entry:shown and law:domain:entry:shown go unreached."
		},
		{
			file: "packages/engine/src/sql/bind.ts",
			original: "\t\tconst ownRange =\n\t\t\t!isNonEmpty(restricted) || table === undefined\n",
			replacement: "\t\tconst ownRange =\n\t\t\ttrue\n",
			why: "A probe decided by a world view reader's restricted range: the Rooms view's body under alphaRead5's restriction makes a probe its installation did not, a third name its installation never minted."
		},
		{
			file: "packages/engine/src/runtime/write/normalize.ts",
			original: "\trelation: facts.relation,\n",
			replacement: "\trelation: facts.stated,\n",
			why: "Two facts of one key written through a query entry are refused as a key conflict named by the entry, where the key's constraint is on its stored relation's table, so the served refusal tables hold no table of it and the apply dies \"grizzle internal invariant: the installation stores relation MyBooking, which a write statement wrote\": the defect this suite met at TEST_SEED=665578811 (4f6206e6e), which d5bd99bdd fixed, and the sixth kept case meets."
		},
		{
			file: "test/support/worlds/model/session/apply.ts",
			original:
				'\tconst checked = Arr.flatMap(keysOf(state.install.base, target), (key) => {\n\t\tconst law = keyLawOf(state, target, key)\n\t\treturn law === undefined || (law.kind === "rangeKey" && !carried.has(law.range))\n\t\t\t? []\n\t\t\t: [{ key, law }]\n\t})\n\tconst byValues = Arr.map(checked, ({ key, law }) => ({\n\t\tkey,\n\t\tlaw,\n\t\tagree: (a: HostFact, b: HostFact): boolean =>\n\t\t\tprojection(a, carriedOnly(key)) === projection(b, carriedOnly(key))\n\t}))\n\tconst byCollision = Arr.flatMap(checked, ({ key, law }) =>\n\t\tlaw.kind === "rangeKey"\n\t\t\t? [\n\t\t\t\t\t{\n\t\t\t\t\t\tkey,\n\t\t\t\t\t\tlaw,\n\t\t\t\t\t\tagree: (a: HostFact, b: HostFact): boolean =>\n\t\t\t\t\t\t\tcollide({ ...law, scalars: carriedOnly(law.scalars) }, a, b)\n\t\t\t\t\t}\n\t\t\t\t]\n\t\t\t: []\n\t)\n\tfor (const { key, law, agree } of [...byValues, ...byCollision]) {\n',
			replacement:
				'\tfor (const [position, key] of keysOf(state.install.base, target).entries()) {\n\t\tconst law = keyLawOf(state, target, key)\n\t\tif (law === undefined || (law.kind === "rangeKey" && !carried.has(law.range))) {\n\t\t\tcontinue\n\t\t}\n\t\tconst agree = (a: HostFact, b: HostFact): boolean =>\n\t\t\tlaw.kind === "rangeKey" && position > 0\n\t\t\t\t? collide({ ...law, scalars: carriedOnly(law.scalars) }, a, b)\n\t\t\t\t: projection(a, carriedOnly(key)) === projection(b, carriedOnly(key))\n',
			why: "The model's key check as it stood before RULES-RANGE-PK-HOST, one pass in which a range primary key's additions agree by equal values alone: Opening's two hours at one room, [0,2) and [0,3), agree on no value, so it finds no host refusal and wants the first stratum's Talk refusal, where grizzle's host normalization refuses the overlapping pair by Opening's primary key before any SQL: both kept cases of TEST_SEED=0xde1b2d29 fail ModelMismatch."
		},
		{
			file: "test/support/worlds/model/session/apply.ts",
			original: "\tconst displaces = spec === undefined || differingOf(spec).length > 0\n",
			replacement:
				"\tconst displaces = spec === undefined || Arr.some(spec.fields, (f) => !Arr.contains(spec.key, f.name))\n",
			why: "The model's put sides as they stood before RULES-RANGE-PUT-SIDES, a pure set's put an addition alone: Opening, keyed by (room, hours) WITHOUT OVERLAPS, is a pure set, so a stratum that deletes one of its facts and puts it has one maker of each side, the model wants the ChangeSet accepted, and grizzle refuses it at compile (ReadBackCrossesStatements): both of RULES-RANGE-PUT-SIDES's kept cases fail ModelMismatch."
		},
		{
			file: "test/support/worlds/model/session/direct.ts",
			original:
				"\t\tunderClaims(policyJudgment(policy), atKeys(relation, keys).length > 0, then)\n",
			replacement:
				"\t\tunderClaims(policyJudgment(policy), factsIn(session.view, relation).length > 0, then)\n",
			why: "A keyed write judged as though every plan scanned its table, a row at none of its keys among the rows it judges, the rule merge-delete held before MERGE-DELETE-JUDGES: the kept MERGE of Event at a key no row holds, beside another Event row, is a ModelMismatch, ok observed where the model allows only the claims' 22P02."
		}
	]
})
