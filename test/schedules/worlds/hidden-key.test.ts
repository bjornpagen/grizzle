import { docsWorld, worldRaceSuite } from "#test/schedules/worlds/support.ts"

import { caseGen, race } from "#test/schedules/worlds/hidden-key.fixtures.ts"

export const aKeyCollisionWithAFactAnotherWorldInsertsConcurrentlyIsRefusedByTheKeysLawOrFailsTransiently =
	worldRaceSuite({
		world: docsWorld,
		space: caseGen,
		race,
		required: ["ended: commit", "ended: refusal", "observed: invariant-rejected", "overlapping"],
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/outcomes/index.ts",
				original: '\t\tcase "rejected":\n\t\tcase "outside":\n\t\t\treturn violation\n',
				replacement:
					'\t\tcase "outside":\n\t\t\treturn violation\n\t\tcase "rejected":\n\t\t\treturn { kind: "failed", error: new ExecutionFailure({ reason: failure }) }\n',
				why: "A law violation PostgreSQL reports is an operational failure, not a typed refusal: a key collision with a fact another world committed fails where it is refused on the key's law."
			}
		]
	})
