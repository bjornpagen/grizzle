import { binaryFixed } from "./binary-fixed.ts"

/** An int2's binary form (its send function's output, big-endian). */
export const binaryInt2 = (value: number): Uint8Array =>
	binaryFixed(2, (view) => view.setInt16(0, value))
