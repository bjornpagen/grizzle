import { binaryFixed } from "./binary-fixed.ts"

/** A timestamptz's binary form from microseconds since the Unix epoch: microseconds since 2000-01-01 UTC, an int8. */
export const binaryTimestamp = (micros: bigint): Uint8Array =>
	binaryFixed(8, (view) => view.setBigInt64(0, micros - 946_684_800_000_000n))
