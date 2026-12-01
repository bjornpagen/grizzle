import { worldRaceSuite } from "#test/schedules/worlds/support.ts"

import { caseGen, race } from "#test/schedules/worlds/filter-write.fixtures.ts"

export const aWriteThroughAnEntryRacingAWriteToTheRelationItsFilterReadsIsOneSerialOrdersOutcome =
	worldRaceSuite({
		space: caseGen,
		race,
		required: ["ended: commit", "ended: refusal", "overlapping", "pool of 1", "pool of 2"],
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/isolation/certify.ts",
				original:
					'\t\tif (isNonEmpty(r.own)) {\n\t\t\treturn { kind: "serializable", candidate: r.candidate, why: { kind: "own", reasons: r.own } }\n\t\t}\n\t\tconst by = serializable.has(r)\n\t\t\t? giversOf(\n\t\t\t\t\tr.view,\n\t\t\t\t\troles.flatMap((other) => (other !== r && serializable.has(other) ? [other.view] : []))\n\t\t\t\t)\n\t\t\t: []\n\t\treturn isNonEmpty(by)\n\t\t\t? { kind: "serializable", candidate: r.candidate, why: { kind: "given", by } }\n\t\t\t: { kind: "readCommitted", candidate: r.candidate }\n',
				replacement: '\t\treturn { kind: "readCommitted", candidate: r.candidate }\n',
				why: "Every judged role is certified READ COMMITTED: a write through an entry, whose filter reads a relation another role writes, runs READ COMMITTED, so it and the write it races commit an outcome no serial order gives."
			}
		]
	})
