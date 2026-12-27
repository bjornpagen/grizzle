/**
 * Compile-time type invariants for pipelined admin connections (`packages/run/src/pg.ts`, `layers.ts`):
 * - `adminConnection` and `meteredAdminConnection`'s `.connection` yield `PipelinedConnection`, which omits
 *   `copyIn` because pg-copy-streams cannot run on a client in pipeline mode.
 * - `MeteredConnection.writeBuffer()` returns the closed two-constructor sum `WriteBufferState` (`"Ready" |
 *   "NeedsDrain"`), never `boolean`.
 */

import type * as R from "@bjornpagen/grizzle-run"
import type { Effect } from "effect"

declare const metered: R.MeteredConnection
declare const pipelined: Effect.Success<typeof R.adminConnection>
declare const full: R.Connection

const asPipelined = (c: R.PipelinedConnection): R.PipelinedConnection => c
const asWriteBufferState = (s: R.WriteBufferState): R.WriteBufferState => s

export const accepted = {
	adminIsPipelined: asPipelined(pipelined),
	meteredIsPipelined: asPipelined(metered.connection),
	connectionWidensToPipelined: asPipelined(full),
	writeBufferState: asWriteBufferState(metered.writeBuffer())
} as const

export const refused = {
	// @ts-expect-error a pipelined admin connection exposes no copyIn
	adminCopyIn: pipelined.copyIn,
	// @ts-expect-error a metered pipelined connection exposes no copyIn
	meteredCopyIn: metered.connection.copyIn,
	// @ts-expect-error PipelinedConnection is not assignable to Connection (which requires copyIn)
	pipelinedAsFull: ((): R.Connection => pipelined)(),
	// @ts-expect-error writeBuffer returns WriteBufferState, never boolean
	writeBufferAsBool: ((): boolean => metered.writeBuffer())()
} as const
