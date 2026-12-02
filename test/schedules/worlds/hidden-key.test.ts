import { ReplayToken } from "@bjornpagen/testing/property"
import { docsWorld, worldRaceSuite } from "#test/schedules/worlds/support.ts"

import { caseGen, race } from "#test/schedules/worlds/hidden-key.fixtures.ts"

export const aKeyCollisionWithAFactAnotherWorldInsertsConcurrentlyIsRefusedByTheKeysLawOrFailsTransiently =
	worldRaceSuite({
		world: docsWorld,
		space: caseGen,
		race,
		required: ["ended: commit", "ended: refusal", "observed: invariant-rejected", "overlapping"],
		kept: [
			{
				token: ReplayToken(
					"test/schedules/worlds/hidden-key.test.ts#aKeyCollisionWithAFactAnotherWorldInsertsConcurrentlyIsRefusedByTheKeysLawOrFailsTransiently:-:0.1.0.0.0.0"
				),
				reason:
					"dan, a direct writer, inserts doc7 and commits after ann's Doc entry's precheck read the key free and before her INSERT's arbiter reaches it: the arbiter's ON CONFLICT DO SELECT meets dan's fact, which row security hides from ann, and PostgreSQL refuses it with a 42501 that names nothing, which failed ann's call as an ExecutionFailure where serially her precheck refuses Doc's primary-key law (seed 0x5cd92359, case 0; the write's diagnosis flight now reads the key's refusal at the precheck, apply/run.ts hiddenOccupant; lane RED-C)",
				since: "2026-12-02"
			}
		],
		kills: [
			{
				file: "packages/grizzle/src/adapter/outcomes/index.ts",
				original: '\t\tcase "rejected":\n\t\tcase "outside":\n\t\t\treturn violation\n',
				replacement:
					'\t\tcase "outside":\n\t\t\treturn violation\n\t\tcase "rejected":\n\t\t\treturn { kind: "failed", error: new ExecutionFailure({ reason: failure }) }\n',
				why: "A law violation PostgreSQL reports is an operational failure, not a typed refusal: a key collision with a fact another world committed fails where it is refused on the key's law."
			},
			{
				file: "packages/grizzle/src/adapter/outcomes/index.ts",
				original:
					'\tif (failure.sqlstate !== sqlstates.insufficientPrivilege || origin.kind !== "statement") {\n',
				replacement:
					'\tif (failure.sqlstate === sqlstates.insufficientPrivilege || origin.kind !== "statement") {\n',
				why: "A 42501 an entry's INSERT raises where its arbiter's DO SELECT meets a fact a direct writer committed after the precheck's snapshot, hidden from the role by row security, is never diagnosed: the call fails as an ExecutionFailure where, the writer's fact committed first, the precheck refuses the key's law."
			}
		]
	})
