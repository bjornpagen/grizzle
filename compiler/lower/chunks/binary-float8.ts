import { binaryFixed } from "./binary-fixed.ts"

/** A float8's binary form (its send function's output, big-endian). */
export const binaryFloat8 = (value: number): Uint8Array =>
	binaryFixed(8, (view) => view.setFloat64(0, value))
