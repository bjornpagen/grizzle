import { docsWorld, worldRaceSuite } from "#test/schedules/worlds/support.ts"

import { caseGen, race } from "#test/schedules/worlds/pooled-roles.fixtures.ts"

export const rolesOfOneLoginInterleavedOnItsPoolLeaveNoRoleClaimsOrTransactionOnTheConnectionHoweverATransactionEnds =
	worldRaceSuite({
		world: docsWorld,
		space: caseGen,
		race,
		required: [
			"ended: commit",
			"ended: refusal",
			"ended: interruption",
			"probed after: interruption",
			"pool of 1",
			"blocked"
		],
		kept: [],
		kills: [
			{
				file: "packages/engine/src/deploy/ledger/ledger.ts",
				original:
					'\tcall("set_config", [lit.text(name, types.text), param(index, types.text), lit.bool(true)])',
				replacement:
					'\tcall("set_config", [lit.text(name, types.text), param(index, types.text), lit.bool(false)])',
				why: "A Db transaction's role and claims are set for the session, not the transaction: once a role's transaction ends, however it ends, its role and claims stand on the pooled connection the next role of the login leases."
			}
		]
	})
