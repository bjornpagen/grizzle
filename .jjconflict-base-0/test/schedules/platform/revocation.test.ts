/**
 * Revocation racing usage: a key revoked at an instant while one to four of its requests are being recorded, before,
 * across, at and after the instant.
 *
 * A race's writers are all grizzle writers or all direct ones (support.ts Writers), and only grizzle writers race the
 * revocation. It deletes the key's active range a request's event lies in and inserts the cut range: a served
 * revocation and a served request are ordered by their borrows of the key's unit, but nothing orders two direct writers
 * there, so a race of direct writers records its requests alone. Direct requests race on PostgreSQL's own locks alone,
 * each first holding the stored owners its appends advance, the month's limit among them (support.ts directSql). With
 * that hold, a race of one direct request checked at COMMIT makes six moves, more than every interleaving covers, and
 * runs under PCT, though its one transaction has one order either way.
 *
 * Usage lies inside its key's active ranges (usageWhileActive, a range coverage), and a revoked key has its revocation
 * (keyRevocation, the revoked state's mirrors with Revocation). The revocation is the fixture's revokeKey: the key's
 * state and revocation by query members that read the key active, and its active range cut at the instant. The
 * harness's oracle explains every outcome by those laws and the program's reads in some serial order: a request is
 * recorded exactly when its window lies inside the key's active range at its place, and the revocation commits exactly
 * when no recorded request outlives the cut. What the explained order reached is the race's own record: a request
 * ending exactly at the instant recorded, one after it refused, and the revocation refused by usage recorded first.
 *
 * Where the required situations come from: races of grizzle writers reach every planted one, the coverage law's
 * refusals, grizzle accepted and refused, and the exact repeats; races of direct writers reach direct accepted; races
 * of either kind reach overlapping writers.
 */

import { steeredAtList } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { commonRequired, raceSuite } from "#test/schedules/platform/support.ts"

import {
	revokeSketchGen,
	resolveRevoke,
	revocationAims
} from "#test/schedules/platform/revocation.fixtures.ts"

export const revocationRacingUsageEveryRaceIsExplainedByTheBillingModelAndConverges = raceSuite(
	{
		sketch: steeredAtList(revokeSketchGen, revocationAims),
		resolve: resolveRevoke,
		required: [
			...commonRequired,
			"law family hit: coverage",
			"planted: a request ending at the revocation recorded",
			"planted: a request after the revocation refused",
			"planted: the revocation refused by later usage"
		],
		kills: [
			{
				file: "packages/grizzle/src/adapter/outcomes/index.ts",
				original: '\t\tcase "rejected":\n\t\tcase "outside":\n\t\t\treturn violation\n',
				replacement:
					'\t\tcase "outside":\n\t\t\treturn violation\n\t\tcase "rejected":\n\t\t\treturn { kind: "failed", error: new ExecutionFailure({ reason: failure }) }\n',
				why: "A law violation PostgreSQL reports is an operational failure, not a typed refusal: a request after the revocation, or a revocation behind later usage, fails where it is refused on its law."
			}
		]
	},
	property.explore
)
