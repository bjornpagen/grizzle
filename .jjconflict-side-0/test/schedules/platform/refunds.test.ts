/**
 * Refunds racing: two or three refunds of one invoice, whose amounts together exceed what is left of it, with its
 * settlements racing them: on a paid invoice a dispute, and on an open invoice its payment and its voiding.
 *
 * The settlements are the workload programs payInvoice, disputeInvoice and voidInvoice: a ChangeSet whose put and arm
 * insertion read one sub-query, the invoice in the state the settlement moves it from, so a settlement applies only to
 * an invoice in that state and is unchanged on any other. Refunds never exceed what the invoice charged
 * (refundWithinInvoice), only a paid invoice is refunded (refundOnlyPaid), and a paid, void or disputed invoice has
 * exactly its payment, voiding or dispute (invoiceSettlement); the harness's oracle explains every outcome by those
 * laws and the programs' reads in some serial order. A direct writer settles the invoice as it read it before the race:
 * it puts the invoice in its new state, its lines and refunds kept, and removes its payment where it gives way.
 *
 * The swarm adds refunds made before the race, the dispute, the voiding, and an open invoice whose payment races its
 * refunds.
 *
 * A race's writers are all grizzle writers or all direct ones (support.ts Writers): a direct writer takes no borrow,
 * so nothing orders it against a served call, and every write here joins the invoice's refunds or settles it. Direct
 * writers race on PostgreSQL's own locks alone: each first holds the invoice (support.ts directSql), which a refund's
 * append and a settlement's put each update in place, and each law is a row check, a key or a foreign key. With its
 * hold, a race of two direct refunds alone, at most one checked before COMMIT, makes six or seven moves, more than
 * every interleaving covers, and runs under PCT. Where the required situations come from: races of grizzle writers
 * reach grizzle accepted, refused and unchanged, a settlement unchanged after another settled it, and the exact
 * repeats; races of direct writers reach direct accepted; races of either kind reach overlapping writers, the check and
 * containment laws' refusals, every other planted situation and every write.
 */

import { property } from "@bjornpagen/testing/property"
import { commonRequired, raceSuite } from "#test/schedules/platform/support.ts"

import { refundSketchGen, resolveRefunds } from "#test/schedules/platform/refunds.fixtures.ts"

export const refundsRacingEveryRaceIsExplainedByTheBillingModelAndConverges = raceSuite(
	{
		sketch: refundSketchGen,
		resolve: resolveRefunds,
		required: [
			...commonRequired,
			"law family hit: check",
			"law family hit: containment",
			"planted: refunds summing to the invoice exactly",
			"planted: a refund one micro over what is left refused",
			"planted: a settlement refused by refunds",
			"planted: a refund of an unpaid invoice refused",
			"planted: a settlement unchanged after another settled it",
			"grizzle unchanged",
			"write: dispute",
			"write: void",
			"write: pay"
		],
		kills: [
			{
				file: "packages/grizzle/src/adapter/outcomes/index.ts",
				original: '\t\tcase "rejected":\n\t\tcase "outside":\n\t\t\treturn violation\n',
				replacement:
					'\t\tcase "outside":\n\t\t\treturn violation\n\t\tcase "rejected":\n\t\t\treturn { kind: "failed", error: new ExecutionFailure({ reason: failure }) }\n',
				why: "A law violation PostgreSQL reports is an operational failure, not a typed refusal: a refund over its invoice, or of an unpaid one, fails where it is refused on its law."
			}
		]
	},
	property.explore
)
