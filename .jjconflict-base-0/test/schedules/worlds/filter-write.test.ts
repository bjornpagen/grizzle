import { ReplayToken } from "@bjornpagen/testing/property"
import { docsWorld, worldRaceSuite } from "#test/schedules/worlds/support.ts"

import { caseGen, race } from "#test/schedules/worlds/filter-write.fixtures.ts"

export const aWriteThroughAnEntryRacingAWriteToTheRelationItsFilterReadsIsOneSerialOrdersOutcome =
	worldRaceSuite({
		world: docsWorld,
		space: caseGen,
		race,
		required: ["ended: commit", "ended: refusal", "overlapping", "pool of 1", "pool of 2"],
		kept: [
			{
				token: ReplayToken(
					"test/schedules/worlds/filter-write.test.ts#aWriteThroughAnEntryRacingAWriteToTheRelationItsFilterReadsIsOneSerialOrdersOutcome:1f.0:0.1.0.0.0.0"
				),
				reason:
					"bob, a direct SERIALIZABLE writer, deleted doc1 and committed after ann's note on it through MyNote committed past his snapshot: his containment trigger's probe read Note at that snapshot, so both committed with the note standing, which the oracle called a broken law, though no borrow orders a direct writer against a served call and docs/errors-and-concurrency.md \"READ COMMITTED writes\" promises no such order (seed 0x95b6cfd2, floor case 0); the direct rival now inserts doc7, the document ann's note names, which breaks no law in any order, so the case is that insertion racing her note at a pool of one, committed",
				since: "2026-12-03"
			}
		],
		kills: []
	})
