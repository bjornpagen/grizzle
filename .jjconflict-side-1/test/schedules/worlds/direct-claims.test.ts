import { docsOneShareWorld, worldRaceSuite } from "#test/schedules/worlds/support.ts"

import { caseGen, race } from "#test/schedules/worlds/direct-claims.fixtures.ts"

export const concurrentWritersThroughWorldsKeepEveryLawAndFailOnlyWithTypedTransientFailures =
	worldRaceSuite({
		world: docsOneShareWorld,
		space: caseGen,
		race,
		required: ["ended: commit", "ended: refusal", "observed: refused", "overlapping"],
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/outcomes/index.ts",
				original: '\t\tcase "rejected":\n\t\tcase "outside":\n\t\t\treturn violation\n',
				replacement:
					'\t\tcase "outside":\n\t\t\treturn violation\n\t\tcase "rejected":\n\t\t\treturn { kind: "failed", error: new ExecutionFailure({ reason: failure }) }\n',
				why: "A law violation PostgreSQL reports is an operational failure, not a typed refusal: a writer through a world whose write breaks a law the other committed fails untyped, where it is refused on the law."
			}
		]
	})
