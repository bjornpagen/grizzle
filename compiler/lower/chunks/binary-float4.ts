import { binaryFixed } from "./binary-fixed.ts"

/** A float4's binary form (its send function's output, big-endian). */
export const binaryFloat4 = (value: number): Uint8Array =>
	binaryFixed(4, (view) => view.setFloat32(0, value))
