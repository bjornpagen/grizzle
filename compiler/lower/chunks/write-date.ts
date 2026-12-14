import { civilFromDays } from "./civil-from-days.ts"
import { civilText } from "./civil-text.ts"

/** A date parameter's text from days since the Unix epoch, as date_out prints it (` BC` for a year of 0 or less). */
export const writeDate = (days: number): string => {
	const [year, month, day] = civilFromDays(BigInt(days))
	return `${civilText(year, month, day)}${year > 0n ? "" : " BC"}`
}
