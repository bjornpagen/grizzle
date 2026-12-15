/**
 * den's deployed wake path on Vercel Queues (packages/run den-queue.ts, v1's den-vercel ported onto den.wake): what it
 * sends, what it acknowledges and serves, and the cron route. A wake whose serve fails (a deployment of a superseded
 * generation answers Stale before any statement) is acknowledged and changes nothing, so a retired deployment's message
 * is harmless: v1's deployment identity, alias and promotion are deleted by design.
 *
 * Oracle: the specification, over an in-memory queue.
 */

import { boolean, element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import {
	consumerAcknowledges,
	cronCalls,
	cronServesEveryFlow,
	deliveries,
	deliveryOwners,
	ringSends,
	sendCases
} from "#test/unit/run/den-queue.fixtures.ts"

/** Ringing sends each wake once a key, in batches within the limit, and never fails its caller. */
export const ringingSendsEachWakeOnceAndNeverFails = property.exhaust(
	finite((source) => source.draw(element(sendCases))),
	{
		needs: {},
		situations: [],
		check: () => ringSends,
		oracle: { kind: "specification", name: "Vercel Queues' sendBatch and idempotency keys" },
		box: "every message sent, and a batch the queue refuses",
		kept: [],
		kills: []
	}
)

/** Every delivery is acknowledged, and only a wake of the roster served, a failing serve included. */
export const everyDeliveryIsAcknowledged = property.exhaust(
	finite((source) => source.draw(element(deliveries))),
	{
		needs: {},
		situations: [],
		check: () => consumerAcknowledges,
		oracle: { kind: "specification", name: "a wake is a hint: acknowledged whatever came of it" },
		box: "a wake of each flow, of a flow the app has not, a payload that is no wake, a serve that fails (a stale deployment's)",
		kept: [],
		kills: []
	}
)

/** A retained route runs each delivery with only its declared app services. */
export const deliveriesUseOnlyAppServices = property.exhaust(
	finite((source) => ({ parallel: source.draw(boolean), reverse: source.draw(boolean) })),
	{
		needs: {},
		situations: [],
		check: () => deliveryOwners,
		oracle: { kind: "specification", name: "a route belongs to the app across deliveries" },
		box: "two distinct minutes in either order, serially and concurrently",
		kept: [],
		kills: [
			{
				file: "packages/run/src/den-queue.ts",
				original:
					"return queue.handleCallback(\n\t\t\t(payload, metadata) => runtime.runPromise(delivered(payload, metadata)),",
				replacement:
					"const caller = yield* Effect.context<never>()\n\t\treturn queue.handleCallback(\n\t\t\t(payload, metadata) => runtime.runPromise(Effect.provide(delivered(payload, metadata), caller)),",
				why: "Adding the builder's ambient services makes them visible to every delivery."
			}
		]
	}
)

/** The cron serves every flow for its minute, only with its secret. */
export const theCronServesEveryFlowWithItsSecret = property.exhaust(
	finite((source) => source.draw(element(cronCalls))),
	{
		needs: {},
		situations: [],
		check: () => cronServesEveryFlow,
		oracle: { kind: "specification", name: "the cron secret's bearer" },
		box: "authorized and not",
		kept: [],
		kills: [
			{
				file: "packages/run/src/den-queue.ts",
				original:
					"const ticked = Effect.flatMap(minuteOf, (minuteMillis) =>\n\t\t\tEffect.forEach(Rec.values(serves), (serve) => serve(minuteMillis))",
				replacement:
					"const caller = yield* Effect.context<never>()\n\t\tconst ticked = Effect.flatMap(minuteOf, (minuteMillis) =>\n\t\t\tEffect.forEach(Rec.values(serves), (serve) => Effect.provide(serve(minuteMillis), caller))",
				why: "Cron serves must be independent of the builder's ambient services."
			}
		]
	}
)
