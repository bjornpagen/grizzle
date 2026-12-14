import { microsText } from "./micros-text.ts"

/** A timestamptz parameter's text from microseconds since the Unix epoch: UTC stated (`+00`), whatever the session's TimeZone. */
export const writeTimestamp = (micros: bigint): string => microsText(micros, "+00")
