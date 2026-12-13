import { type CodePointSet, codePointSet, type Interval } from "#text/codepoints.ts"
import { boundaryBeforeRuns } from "#text/nfc.generated.ts"

export { boundaryBeforeRuns }

/**
 * The code points a text has a Unicode normalization boundary before (UAX #15 section 9): each of NFC_Quick_Check Yes
 * and canonical combining class 0 (nfc.generated.ts boundaryBeforeRuns). A text of these alone is in NFC, and two texts
 * in NFC joined before one are in NFC. It accepts and never refuses: a text holding a code point outside it may still
 * be in NFC, which only a normalization decides.
 */
export const boundaryBefore: CodePointSet = codePointSet(
	boundaryBeforeRuns.split(",").map((run): Interval => {
		const [start = 0, count = 0] = run.split(":").map((n) => Number.parseInt(n, 36))
		return [start, start + count - 1]
	})
)
