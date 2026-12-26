/**
 * Compile-time enforcement of `DenQueue` on writes, loads, and cross-flow den drains (packages/run/src/den-wake.ts
 * `WakeService`, run.ts `write` and `load`, den.ts `FlowOf`):
 * - A write or load whose `wakes` tuple is `readonly []` requires only `QueryDb | Deadline` / `CopyDb | Deadline`
 *   (zero burden on schemas without flows).
 * - A write or load whose `wakes` tuple is non-empty (or widened `ReadonlyArray<string>`) requires `DenQueue` in its
 *   Effect context: omitting `DenQueue` is a compile-time error, never silent degradation to the minute cron.
 * - A den flow whose programs wake another flow requires `DenQueue` in `den.drain` / `den.wake`; a standalone flow
 *   whose programs wake nothing requires `FlowEnv<L>` alone.
 */

import * as R from "@bjornpagen/grizzle-run"
import { type Effect } from "effect"

declare const role: R.Role<"l_app", "asker", Record<string, never>, false>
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
declare const widenedWrite: R.Write<
	{ readonly code: string },
	Record<string, never>,
	Record<string, never>,
	"l_app",
	"asker",
	ReadonlyArray<string>
>
declare const quietLoad: R.Load<
	Record<string, never>,
	{ readonly rows: ReadonlyArray<{ readonly code: string }> },
	never,
	Record<string, never>,
	"l_app",
	"asker",
	readonly []
>
declare const wakingLoad: R.Load<
	Record<string, never>,
	{ readonly rows: ReadonlyArray<{ readonly code: string }> },
	never,
	Record<string, never>,
	"l_app",
	"asker",
	readonly ["Works", "Audit"]
>

const who = R.principal(role, {})

type ServicesOf<E> = E extends Effect.Effect<infer _A, infer _E, infer R> ? R : never
type RequiresOnly<Allowed, Actual extends Allowed> = Actual

/** Positive control: a write with `wakes: readonly []` compiles without `DenQueue`. */
export const quietWriteNeedsNoQueue: Effect.Effect<
	Record<string, never>,
	R.WriteError<Record<string, never>>,
	R.QueryDb<"l_app"> | R.Deadline
> = R.write(quietWrite, { code: "a" }, who)

/** Positive control: a write with non-empty `wakes` compiles when `DenQueue` is in context. */
export const wakingWriteWithQueue: Effect.Effect<
	Record<string, never>,
	R.WriteError<Record<string, never>>,
	R.QueryDb<"l_app"> | R.Deadline | R.DenQueue
> = R.write(wakingWrite, { code: "a" }, who)

const wakingWriteCall = R.write(wakingWrite, { code: "a" }, who)
const widenedWriteCall = R.write(widenedWrite, { code: "a" }, who)

export type WakingWriteWithoutQueueRefused = RequiresOnly<
	R.QueryDb<"l_app"> | R.Deadline,
	// @ts-expect-error wakingWrite has non-empty wakes (`readonly ["Works"]`) so running without DenQueue must fail typecheck
	ServicesOf<typeof wakingWriteCall>
>

export type WidenedWriteWithoutQueueRefused = RequiresOnly<
	R.QueryDb<"l_app"> | R.Deadline,
	// @ts-expect-error a widened ReadonlyArray<string> wakes may be non-empty, so omitting DenQueue must fail typecheck
	ServicesOf<typeof widenedWriteCall>
>

/** Positive control: a load with `wakes: readonly []` compiles without `DenQueue`. */
export const quietLoadNeedsNoQueue: Effect.Effect<
	R.LoadOutcome<Record<string, never>, never>,
	R.WriteError<Record<string, never>>,
	R.CopyDb<"l_app"> | R.Deadline
> = R.load(quietLoad, {}, [{ rows: [{ code: "a" }] }], who)

/** Positive control: a load with non-empty `wakes` compiles when `DenQueue` is in context. */
export const wakingLoadWithQueue: Effect.Effect<
	R.LoadOutcome<Record<string, never>, never>,
	R.WriteError<Record<string, never>>,
	R.CopyDb<"l_app"> | R.Deadline | R.DenQueue
> = R.load(wakingLoad, {}, [{ rows: [{ code: "a" }] }], who)

const wakingLoadCall = R.load(wakingLoad, {}, [{ rows: [{ code: "a" }] }], who)

export type WakingLoadWithoutQueueRefused = RequiresOnly<
	R.CopyDb<"l_app"> | R.Deadline,
	// @ts-expect-error wakingLoad has non-empty wakes (`readonly ["Works", "Audit"]`) so omitting DenQueue must fail typecheck
	ServicesOf<typeof wakingLoadCall>
>

declare const quietFlow: R.FlowOf<{
	readonly claim: R.Write<
		{
			readonly root: Uint8Array
			readonly task: Uint8Array
			readonly holder: Uint8Array
			readonly lease: bigint
		},
		R.den.ClaimAnswer,
		Record<string, never>,
		"l_app",
		"asker",
		readonly []
	>
	readonly spend: R.Write<
		R.den.AttemptKeys,
		R.den.HolderEndRow,
		Record<string, never>,
		"l_app",
		"asker",
		readonly []
	>
	readonly requeue: R.Write<
		R.den.AttemptKeys & { readonly how: R.den.EndHow; readonly delay: bigint },
		R.den.HolderEndRow,
		Record<string, never>,
		"l_app",
		"asker",
		readonly []
	>
	readonly lapse: R.Write<
		{ readonly root: Uint8Array; readonly task: Uint8Array; readonly attempt: Uint8Array },
		R.den.LapseRow,
		Record<string, never>,
		"l_app",
		"asker",
		readonly []
	>
	readonly admit: R.Write<
		Readonly<Record<string, never>>,
		unknown,
		Record<string, never>,
		"l_app",
		"asker",
		readonly []
	>
	readonly finishGroups: R.Write<
		Readonly<Record<string, never>>,
		unknown,
		Record<string, never>,
		"l_app",
		"asker",
		readonly []
	>
	readonly schedules: readonly []
	readonly kinds: {
		readonly Work: R.den.KindManifest<
			R.den.DueRow,
			Record<string, never>,
			R.den.BareFail<Record<string, never>, "l_app", "asker", readonly []>,
			"l_app",
			"asker",
			readonly []
		>
	}
}>

declare const crossFlow: R.FlowOf<{
	readonly claim: R.Write<
		{
			readonly root: Uint8Array
			readonly task: Uint8Array
			readonly holder: Uint8Array
			readonly lease: bigint
		},
		R.den.ClaimAnswer,
		Record<string, never>,
		"l_app",
		"asker",
		readonly []
	>
	readonly spend: R.Write<
		R.den.AttemptKeys,
		R.den.HolderEndRow,
		Record<string, never>,
		"l_app",
		"asker",
		readonly []
	>
	readonly requeue: R.Write<
		R.den.AttemptKeys & { readonly how: R.den.EndHow; readonly delay: bigint },
		R.den.HolderEndRow,
		Record<string, never>,
		"l_app",
		"asker",
		readonly []
	>
	readonly lapse: R.Write<
		{ readonly root: Uint8Array; readonly task: Uint8Array; readonly attempt: Uint8Array },
		R.den.LapseRow,
		Record<string, never>,
		"l_app",
		"asker",
		readonly []
	>
	readonly admit: R.Write<
		Readonly<Record<string, never>>,
		unknown,
		Record<string, never>,
		"l_app",
		"asker",
		readonly []
	>
	readonly finishGroups: R.Write<
		Readonly<Record<string, never>>,
		unknown,
		Record<string, never>,
		"l_app",
		"asker",
		readonly []
	>
	readonly schedules: readonly []
	readonly kinds: {
		readonly StepA: R.den.KindManifest<
			R.den.DueRow,
			Record<string, never>,
			R.den.BareFail<Record<string, never>, "l_app", "asker", readonly []>,
			"l_app",
			"asker",
			readonly ["FlowB"]
		>
	}
}>

declare const workHandler: R.den.Handler<
	Record<string, never>,
	Record<string, never>,
	R.den.Bare,
	never
>

/** Positive control: draining a standalone flow needs `FlowEnv` alone (no `DenQueue`). */
export const quietDrain: Effect.Effect<
	R.den.Drained,
	R.WriteError<R.RefusalKeys>,
	R.den.FlowEnv<"l_app">
> = R.den.drain(quietFlow, R.den.workers(quietFlow, { Work: workHandler }), who, 10_000)

/** Positive control: draining a flow whose task wakes `FlowB` compiles with `DenQueue`. */
export const crossDrainWithQueue: Effect.Effect<
	R.den.Drained,
	R.WriteError<R.RefusalKeys>,
	R.den.FlowEnv<"l_app"> | R.DenQueue
> = R.den.drain(crossFlow, R.den.workers(crossFlow, { StepA: workHandler }), who, 10_000)

const crossDrainCall = R.den.drain(
	crossFlow,
	R.den.workers(crossFlow, { StepA: workHandler }),
	who,
	10_000
)

export type CrossDrainWithoutQueueRefused = RequiresOnly<
	R.den.FlowEnv<"l_app">,
	// @ts-expect-error crossFlow's StepA done end wakes FlowB, so draining without DenQueue must fail typecheck
	ServicesOf<typeof crossDrainCall>
>

/** An attempt's keys as a generated module states them: the branded `R.Sha256`, not den's own `Uint8Array`. */
interface GeneratedAttemptKeys {
	readonly root: R.Sha256
	readonly task: R.Sha256
	readonly attempt: R.Sha256
	readonly holder: R.Sha256
}

/**
 * A flow's manifest as a generated module declares it (Den.Emit `manifestDecl`): every den program's input states its
 * keys as `R.Sha256`, each walk's rows are the module's own, and a kind that fails with no value states `failed` as
 * the record `{ tag: "Bare"; program }` over the flow's FailAttempt, whose commit wakes `W`.
 */
interface GeneratedManifest<W extends ReadonlyArray<string>> {
	readonly claim: R.Write<
		{
			readonly root: R.Sha256
			readonly task: R.Sha256
			readonly holder: R.Sha256
			readonly lease: bigint
		},
		R.den.ClaimAnswer,
		Record<string, never>,
		"l_app",
		"asker",
		readonly []
	>
	readonly spend: R.Write<
		GeneratedAttemptKeys,
		R.den.HolderEndRow,
		Record<string, never>,
		"l_app",
		"asker",
		readonly []
	>
	readonly requeue: R.Write<
		GeneratedAttemptKeys & { readonly how: R.den.EndHow; readonly delay: bigint },
		R.den.HolderEndRow,
		Record<string, never>,
		"l_app",
		"asker",
		readonly []
	>
	readonly lapse: R.Write<
		{ readonly root: R.Sha256; readonly task: R.Sha256; readonly attempt: R.Sha256 },
		R.den.LapseRow,
		Record<string, never>,
		"l_app",
		"asker",
		readonly []
	>
	readonly admit: R.Write<
		Readonly<Record<string, never>>,
		unknown,
		Record<string, never>,
		"l_app",
		"asker",
		readonly []
	>
	readonly finishGroups: R.Write<
		Readonly<Record<string, never>>,
		unknown,
		Record<string, never>,
		"l_app",
		"asker",
		readonly []
	>
	readonly schedules: readonly []
	readonly kinds: {
		readonly Work: {
			readonly due: R.Read<
				{ readonly limit: bigint },
				ReadonlyArray<{
					readonly due: bigint
					readonly note: string
					readonly root: R.Sha256
					readonly task: R.Sha256
				}>,
				"l_app",
				"asker"
			>
			readonly expired: R.Read<
				{ readonly limit: bigint },
				ReadonlyArray<{
					readonly attempt: R.Sha256
					readonly root: R.Sha256
					readonly task: R.Sha256
					readonly until: bigint
				}>,
				"l_app",
				"asker"
			>
			readonly done: R.DenEnd<{ readonly seen: bigint }, "l_app", "asker", readonly []>
			readonly failed: {
				readonly tag: "Bare"
				readonly program: R.Write<
					GeneratedAttemptKeys,
					R.den.HolderEndRow,
					Record<string, never>,
					"l_app",
					"asker",
					W
				>
			}
		}
	}
}

/**
 * The flows as a generated module declares them: its `.d.ts` states `R.FlowOf` of the manifest's type, so that type
 * alone decides what a consumer's handlers and drains are checked against.
 */
declare const generatedFlow: R.FlowOf<GeneratedManifest<readonly []>>
declare const generatedWakingFlow: R.FlowOf<GeneratedManifest<readonly ["FlowB"]>>

declare const noteHandler: R.den.Handler<
	{ readonly note: string },
	{ readonly seen: bigint },
	R.den.Bare,
	never
>

/**
 * Positive control: a generated bare-failure flow binds its kind (its handler takes the walk's own members and
 * answers the done end's output, failing with no value), and draining it needs `FlowEnv` alone.
 */
export const generatedDrain: Effect.Effect<
	R.den.Drained,
	R.WriteError<R.RefusalKeys>,
	R.den.FlowEnv<"l_app">
> = R.den.drain(generatedFlow, R.den.workers(generatedFlow, { Work: noteHandler }), who, 10_000)

/** Positive control: a generated flow whose FailAttempt wakes `FlowB` drains with `DenQueue`. */
export const generatedWakingDrainWithQueue: Effect.Effect<
	R.den.Drained,
	R.WriteError<R.RefusalKeys>,
	R.den.FlowEnv<"l_app"> | R.DenQueue
> = R.den.drain(
	generatedWakingFlow,
	R.den.workers(generatedWakingFlow, { Work: noteHandler }),
	who,
	10_000
)

const generatedWakingDrainCall = R.den.drain(
	generatedWakingFlow,
	R.den.workers(generatedWakingFlow, { Work: noteHandler }),
	who,
	10_000
)

export type GeneratedWakingDrainWithoutQueueRefused = RequiresOnly<
	R.den.FlowEnv<"l_app">,
	// @ts-expect-error the generated flow's bare FailAttempt wakes FlowB, so draining without DenQueue must fail typecheck
	ServicesOf<typeof generatedWakingDrainCall>
>
