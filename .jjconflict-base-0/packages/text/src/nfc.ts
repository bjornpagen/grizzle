import { boundaryAfterRuns, boundaryBeforeRuns } from "#text/nfc.generated.ts"

export { boundaryAfterRuns, boundaryBeforeRuns }
import { type CharSet, charSet, type Interval } from "#text/regex/charset.ts"

/** The code points runs `start:count` in base 36 hold (nfc.generated.ts). */
const setOf = (runs: string): CharSet =>
	charSet(
		runs.split(",").map((run): Interval => {
			const [start = 0, count = 0] = run.split(":").map((n) => Number.parseInt(n, 36))
			return [start, start + count - 1]
		})
	)

/**
 * The code points a text has a Unicode normalization boundary before (UAX #15 section 9): each of NFC_Quick_Check Yes
 * and canonical combining class 0 (nfc.generated.ts boundaryBeforeRuns). A text of these alone is in NFC, and two texts
 * in NFC joined before one are in NFC.
 */
export const boundaryBefore: CharSet = setOf(boundaryBeforeRuns)

/**
 * The code points a text has a normalization boundary after as well as before (nfc.generated.ts boundaryAfterRuns):
 * of boundaryBefore, each decomposing to itself and the first of no canonical composition, so a text in NFC ending in
 * one, joined to any text in NFC, is in NFC.
 */
export const boundaryAfter: CharSet = setOf(boundaryAfterRuns)
