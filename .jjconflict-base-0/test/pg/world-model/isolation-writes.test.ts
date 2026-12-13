import { ReplayToken } from "@bjornpagen/testing/property"
import { crossing, writesRequired } from "#test/pg/world-model/isolation-writes.fixtures.ts"
import { reachingPastRefused } from "#test/support/worlds/drive/acting.ts"
import {
	dbSession,
	directTransaction,
	docsInstalls,
	docsTenantRealities,
	leadsOf,
	programProperty
} from "#test/support/worlds/drive/suite.ts"

/**
 * The worlds model: isolation, writes: every write through an entry meets its world, and no tenant's facts or other
 * login's objects are reachable. Its budget is its own, runs 25; its key-conflict kill (MyBooking's, where it was
 * found) is caught by its kept TenantDoc case, which its witnesses no longer draw once the worlds model's derived
 * relations went.
 */
export const isolationWrites = programProperty({
	installs: docsInstalls,
	focus: crossing,
	steps: 10,
	budget: { floor: 7, steered: 128 },
	required: writesRequired,
	realities: docsTenantRealities,
	lead: leadsOf(directTransaction(writesRequired), dbSession(writesRequired)),
	check: reachingPastRefused,
	kept: [
		{
			token: ReplayToken(
				"test/pg/world-model/isolation-writes.test.ts#isolationWrites:10000020.1c:0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
			),
			reason:
				"a direct session's MERGE ... DELETE of Doc by its keys, its role holding Doc whole and writing it through a narrowing entry: since 78ed34da its read policy (physical/ddl/roles.ts Reader) shows it every row, so the MERGE matches a row its write policy does not admit deleting and PostgreSQL refuses 42501 (ExecMergeMatched), where a DELETE skips the row; the model's MERGE now matches every row it reads (steered seed 0x3c9301d1, case 32)",
			since: "2026-12-11"
		},
		{
			token: ReplayToken(
				"test/pg/world-model/isolation-writes.test.ts#isolationWrites:1c02170571d00073d0.31:1.0.0.0.0.1.1.0.1.0.0.0.1.0.0.0.0.1.0.0.1.1.0.1.1.1.1.0.0.0.0.1.1.1.1.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.1.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
			),
			reason:
				"an insert of {plan_via: 0} through View0, a query entry whose head names Org's plan plan_via, its Doc and Org matched at literal keys: the served member admitted its facts by the relation's key heads, read by Org's field names, which name none of the entry's, so the host refused every fact of it as factShape (main's red at 3e47c8f8a, from GENPK's 55fce798e; its token run on to the program's end past the refused apply)",
			since: "2026-11-23"
		},
		{
			token: ReplayToken(
				"test/pg/world-model/isolation-writes.test.ts#isolationWrites:40000006000000000.25:0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.1.0.0.0.0.0.0.0.1.0.0.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
			),
			reason:
				"an insert through TenantDoc, the editor's query entry over Doc at its Tenant's org, of a fact whose id a Doc already holds: the write is refused as a key conflict, its key's constraint on Doc's table, which the served refusal tables name by Doc, where the entry's own name names no table of them (found by the MyBooking kill's mutant at 200 runs, once the worlds model's derived relations went and the floor's witnesses no longer drew it; its token run on past the refused apply to the program's end)",
			since: "2026-11-23"
		},
		{
			token: ReplayToken(
				"test/pg/world-model/isolation-writes.test.ts#isolationWrites:-:1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1.0.0.3.0.0.0.0.0.1.1.3.0.0.0.0.0.1.4.0.0.0.1.1.4.0.0.0.0.0.1.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
			),
			reason:
				"alpha's put of View0, a query entry over Note whose filter reads Visit at no 0: the displacing pair's DELETE was the first statement to read Visit, outside every unit, through the row policy it deletes under, and its insert read the input from a carrier filled before the DELETE, joined with no row the call holds, so the gate refused the insert unowned, the precheck between them making no row (BorrowRefused at rotating seed 0xb9e9919e, case 476, diagnosed by lane G-BORROWS); fixed by construction, the put admitted after its precheck and before its writes, one statement filling the facts inside the entry's check, joined with Visit, which each write reads (write/schedule/plan.ts putOps, lane G-PUT)",
			since: "2026-12-03"
		},
		{
			token: ReplayToken(
				"test/pg/world-model/isolation-writes.test.ts#isolationWrites:-:1.0.g.0.1.1.0.0.0.0.1.1.1.0.1.1.0.0.0.0.0.1.1.0.0.1.0.0.0.0.0.7.1.2.0.0.0.0.1.1.0.0.1.4.0.heg.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
			),
			reason:
				"alpha's View0 key probe (physical/ddl/roles.ts writePlan), an EXISTS over Share at the probed doc and user whose NOT EXISTS reads the membership of View0's filter at that Share row: the membership held the Session claims, which it reads twice, in its match and under its negation, as a MATERIALIZED CTE inside that sub-link, which PostgreSQL runs again for every Share row it is read at, so the plan check refused the installation (main's red at 6a84bf56, from RED-D2's sub-link check 47eea4ef)",
			since: "2026-12-05"
		},
		{
			token: ReplayToken(
				"test/pg/world-model/isolation-writes.test.ts#isolationWrites:-:1.0.1.0.0.0.0.0.1.0.0.0.0.0.0.0.1.0.0.0.1.0.0.0.1.1.3.0.0.0.0.1.1.0.35.0.0.0.0.1.0.0.1.0.0.0.0.0.0.0.2.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
			),
			reason:
				"alpha's insert of {doc, plan_via: 1} through View0, a query entry over Org whose filter reads Doc at the Org's id and Org again there, read back by its delta: the filter reads the target the ChangeSet writes, so grizzle refused the read-back when it compiled, its delta not what the ChangeSet wrote to View0 (write/frontend/compile.ts deltaOf), where the worlds model's definition reads held Org once, as a set, and judged the delta Org's, the insert outside-world (main's red at febef3f6, found by HAND-GRANT-UNIT's gate at rotating seed 0x5d5620d3, case 213)",
			since: "2026-12-08"
		},
		{
			token: ReplayToken(
				"test/pg/world-model/isolation-writes.test.ts#isolationWrites:-:0.3.1.1.0.3.2.1.7.1.0.1.3.1.0.0.0.0.2.2.0.3.0.0.0.8.3.spozcn.1.1qvzaah.1.1ddnla7.1.bgrxps.1.1s72h98.1.1s4twcj.1.1nkaytn.1.1oe0re6.1.1egbaaq.1.1jzbexs.1.18ebco.1.esr2ii.1.x94dzq.1.1s49sya.1.138qrds.1.16fogt6.1.6fks5g.1.117auzn.1.wee7bq.1.a3yu0j.1.vjhzow.1.1vsnlc3.1.lfbdak.1.vkx8yq.1.rdd3j5.1.k7yaqw.1.ppfxv6.1.1cbye6l.1.o305f3.1.128c3sn.1.ug4bu.1.1ecspj5.1.r0yl55.1.1gibbsf.1.1gqvh8w.1.b9o6we.1.qy0a6f.1.1bvkjjg.1.jwq5l0.1.1ubqotp.1.12u3est.1.a6jdzx.1.1cf95n1.1.94t3hd.1.hhxd6c.1.1dn3hzk.1.1395te8.1.1rf5xd4.1.1cmeh38.1.1mp7hin.1.1m73dov.1.1o7isvm.1.9lodop.1.y44xts.1.fe9s7u.1.1cc6i4l.1.qwj0dm.0.1.0.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.0.0"
			),
			reason:
				"the editor's write program over Docs, its entries TenantDoc (Doc at its Tenant's org), PlanOrg (Org at plan >= 1) and EdNote (Note at author u_ed): a filtered entry's filter, inlined into its admission's statement, reads the input's row under the statement's aliases, so it names its own FROM items past the statement's (write/entry/precheck.ts membershipOf), where naming them from r1 again gives one of them the alias of the input whose row it reads and the program is an ICE at the printer's scope check (sql/scope.ts); the witness of the precheck's filtered-entry kill, moved here from compile.test.ts, whose View2 put no longer reaches the collision since S-PUSH's 9e7095ef (found by lane S-ISO's fuzz of that kill's mutant)",
			since: "2026-12-08"
		}
	],
	kills: [
		{
			file: "packages/engine/src/write/entry/precheck.ts",
			original:
				"\t\t\t\t\t\t\t\t\tnames: w.names,\n\t\t\t\t\t\t\t\t\tcatalog: check.catalog,\n\t\t\t\t\t\t\t\t\trow: value,\n\t\t\t\t\t\t\t\t\tcomposing: composedBy(w.cx.supply)\n",
			replacement:
				"\t\t\t\t\t\t\t\t\tnames: w.names,\n\t\t\t\t\t\t\t\t\tcatalog: check.catalog,\n\t\t\t\t\t\t\t\t\trow: value,\n\t\t\t\t\t\t\t\t\tcomposing: { start: () => ({ relationStart: 1, columnStart: 1 }), compose: () => {} }\n",
			why: "A filtered entry's filter inlined into its admission's statement composes none of its names with the statement's: it names its FROM items from r1 again, where its row reads the statement's aliases, so one of them takes the alias of the input whose row it reads, and the sixth kept case's editor write program is an ICE at the printer's scope check (sql/scope.ts), where compile.test.ts's View2 put, which met it until 9e7095ef, no longer reaches the collision."
		},
		{
			file: "test/support/worlds/model/session/apply.ts",
			original: "\t\tArr.filter(read, (r) => r === first.target).length === 1\n",
			replacement: "\t\tread.includes(first.target)\n",
			why: "A written entry's definition reads its target once, as a set holds it, where its filter reads it again: the fifth kept case's read-back of View0's delta, whose filter reads Org beside its supplying occurrence, is judged Org's delta and the insert outside-world, where grizzle refuses the read-back when it compiles."
		},
		{
			file: "packages/engine/src/write/frontend/compile.ts",
			original:
				"\t\t\t\t\t\t\tadmitted: keyHeading(columnsOf(relation, target), admitted, facts),\n",
			replacement:
				'\t\t\t\t\t\t\tadmitted: keyHeading(columnsOf(relation, { kind: "whole" }), admitted, facts),\n',
			why: "A query entry's facts are admitted by the key heads of the relation it writes, read by that relation's field names, so an entry whose head renames a field (View0's plan_via, Org's plan) admits its facts by an empty heading and the host refuses every one as factShape: the defect this property met at main's 3e47c8f8a, from GENPK's 55fce798e."
		},
		{
			file: "packages/engine/src/runtime/write/normalize.ts",
			original: "\trelation: facts.relation,\n",
			replacement: "\trelation: facts.stated,\n",
			why: 'Two facts of one key written through a query entry are refused as a key conflict named by the entry, where the key\'s constraint is on its stored relation\'s table, so the served refusal tables hold no table of it and the apply dies "grizzle internal invariant: the installation stores relation MyBooking, which a write statement wrote": the defect the isolation suite this property was split from met at the 26e3c15f pin (its "second cause", TODO at 153af6b60), which d5bd99bdd fixed.'
		},
		{
			file: "packages/engine/src/lower/optimize/cte-policy/index.ts",
			original:
				'\tconst perRow = reads === "atRow" ? everyRead : readPerRow(d.order, d.references)\n',
			replacement:
				"\tconst perRow = reads !== reads ? everyRead : readPerRow(d.order, d.references)\n",
			why: "A membership holds a part it reads twice as a CTE: the fourth kept case's View0 key probe holds the Session claims as a MATERIALIZED CTE inside the NOT EXISTS correlated with the probed Share row, and the plan check refuses the installation."
		}
	]
})
