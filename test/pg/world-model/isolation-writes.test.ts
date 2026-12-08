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
		}
	],
	kills: [
		{
			file: "test/support/worlds/model/session/apply.ts",
			original: "\t\tArr.filter(read, (r) => r === first.target).length === 1\n",
			replacement: "\t\tread.includes(first.target)\n",
			why: "A written entry's definition reads its target once, as a set holds it, where its filter reads it again: the fifth kept case's read-back of View0's delta, whose filter reads Org beside its supplying occurrence, is judged Org's delta and the insert outside-world, where grizzle refuses the read-back when it compiles."
		},
		{
			file: "packages/engine/src/write/frontend/compile.ts",
			original:
				'\t\t\t\t\t\t\tadmitted: target.kind === "whole" ? keyHeading(relation, admitted, facts) : admitted,\n',
			replacement: "\t\t\t\t\t\t\tadmitted: keyHeading(relation, admitted, facts),\n",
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
			original: '\t\t} else if (reads === "atRow") {\n',
			replacement: "\t\t} else if (reads !== reads) {\n",
			why: "A membership holds a part it reads twice as a CTE: the fourth kept case's View0 key probe holds the Session claims as a MATERIALIZED CTE inside the NOT EXISTS correlated with the probed Share row, and the plan check refuses the installation."
		}
	]
})
