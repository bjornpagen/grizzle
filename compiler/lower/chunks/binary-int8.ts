import { binaryFixed } from "./binary-fixed.ts"

/** An int8's binary form (its send function's output, big-endian). */
export const binaryInt8 = (value: bigint): Uint8Array =>
	binaryFixed(8, (view) => view.setBigInt64(0, value))
