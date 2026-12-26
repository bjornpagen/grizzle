/**
 * Compile-time enforcement of `DenWake` on `gEdge.mount` and `authorize.write` (packages/edge/src/mount.ts,
 * authorize.ts):
 * - Endpoints with only quiet writes (`wakes: readonly []`) have type `Endpoints<L, Query<L>, Attested>` and mount cleanly with
 *   `denWake: { tag: "None" }` or `denWake: { tag: "Queue", layer }`.
 * - Endpoints with any waking write (`wakes: readonly ["Works"]`) have type `Endpoints<L, WakingQuery<L>, Attested>` and
 *   statically require `denWake: { tag: "Queue", layer }`: mounting with `denWake: { tag: "None" }` or an unnarrowed
 *   `DenWake<Env>` union is a compile-time error.
 */

import * as R from "@bjornpagen/grizzle-run"
import type { Json } from "@bjornpagen/grizzle-text/json"
import { Effect, Layer } from "effect"
import { authorize, type Query, type WakingQuery } from "#edge/authorize.ts"
import type { ClerkConfig } from "#edge/clerk.ts"
import type { Endpoints, ToolCall } from "#edge/generated.ts"
import { type DenWake, mount, type WorkersHost } from "#edge/mount.ts"

interface Env {
	readonly DEN_QUEUE: R.denCloudflareQueue.CloudflareQueueBinding
}

declare const clerk: ClerkConfig<Env>
declare const host: WorkersHost<Env>
declare const role: R.Role<"l_app", "asker", { readonly sub: string }, false>
declare const quietWrite: R.Write<
	{ readonly code: string },
	Record<string, never>,
	Record<string, never>,
	"l_app",
	"asker",
	readonly []
>
declare const wakingWrite: R.Write<
	{ readonly code: string },
	Record<string, never>,
	Record<string, never>,
	"l_app",
	"asker",
	readonly ["Works"]
>
declare const quietEndpoints: Endpoints<"l_app", Query<"l_app">, false>
declare const wakingEndpoints: Endpoints<"l_app", WakingQuery<"l_app">, false>
declare const ambiguousWake: DenWake<Env>

const decode = (): R.Encoded<{ readonly code: string }> => ({
	tag: "Encoded",
	value: { code: "a" }
})
const encode = (): Json => ({ tag: "JsonObject", members: new Map() })

/** Positive control: `authorize.write` on a quiet write needs `Query<L>` alone. */
export const quietAuthorize: ToolCall<Query<"l_app">>["authorize"] = authorize.write(
	quietWrite,
	role,
	decode,
	encode
)

/** Positive control: `authorize.write` on a waking write requires `WakingQuery<L>` (`Query<L> | R.DenQueue`). */
export const wakingAuthorize: ToolCall<WakingQuery<"l_app">>["authorize"] = authorize.write(
	wakingWrite,
	role,
	decode,
	encode
)

// @ts-expect-error authorize.write on a waking write requires R.DenQueue, never Query<L> alone
export const wakingAuthorizeAsQuiet: ToolCall<Query<"l_app">>["authorize"] = authorize.write(
	wakingWrite,
	role,
	decode,
	encode
)

/** Positive control: quiet endpoints mount cleanly with `denWake: { tag: "None" }`. */
export const mountQuietNone = mount({
	modules: [quietEndpoints],
	clerk,
	mcp: { tag: "Unserved" },
	onCommit: { tag: "None" },
	denWake: { tag: "None" },
	kind: "workers",
	host
})

/** Positive control: waking endpoints mount cleanly with `denWake: { tag: "Queue", layer }`. */
export const mountWakingQueue = mount({
	modules: [wakingEndpoints],
	clerk,
	mcp: { tag: "Unserved" },
	onCommit: { tag: "None" },
	denWake: {
		tag: "Queue",
		layer: (env) => R.denCloudflareQueue.layer(env.DEN_QUEUE)
	},
	kind: "workers",
	host
})

/** Positive control: mixed quiet + waking modules mount cleanly when `denWake` is `Queue`. */
export const mountMixedQueue = mount({
	modules: [wakingEndpoints, quietEndpoints],
	clerk,
	mcp: { tag: "Unserved" },
	onCommit: { tag: "None" },
	denWake: {
		tag: "Queue",
		layer: () => Layer.succeed(R.DenQueue, { ring: () => Effect.void })
	},
	kind: "workers",
	host
})

export const mountWakingWithoutQueue = mount({
	modules: [wakingEndpoints],
	clerk,
	mcp: { tag: "Unserved" },
	onCommit: { tag: "None" },
	// @ts-expect-error mounting endpoints with non-empty wakes when denWake is None must fail typecheck
	denWake: { tag: "None" },
	kind: "workers",
	host
})

export const mountWakingWithAmbiguousWake = mount({
	modules: [wakingEndpoints],
	clerk,
	mcp: { tag: "Unserved" },
	onCommit: { tag: "None" },
	// @ts-expect-error an unnarrowed DenWake union may be None at runtime, so waking endpoints must fail typecheck
	denWake: ambiguousWake,
	kind: "workers",
	host
})
