import { binaryFixed } from "./binary-fixed.ts"

/** A date's binary form from days since the Unix epoch: days since 2000-01-01, an int4. */
export const binaryDate = (days: number): Uint8Array =>
	binaryFixed(4, (view) => view.setInt32(0, days - 10_957))
