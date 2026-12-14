import { binaryFixed } from "./binary-fixed.ts"

/** An int4's binary form (its send function's output, big-endian). */
export const binaryInt4 = (value: number): Uint8Array =>
	binaryFixed(4, (view) => view.setInt32(0, value))
