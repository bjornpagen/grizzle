import { microsText } from "./micros-text.ts"

/** A timestamp's JSON text from microseconds since the Unix epoch: UTC with no offset. */
export const jsonTimestamp = (micros: bigint): string => microsText(micros, "")
