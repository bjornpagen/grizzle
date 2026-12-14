import { civilFromDays } from "./civil-from-days.ts"
import { civilText } from "./civil-text.ts"

/** Microseconds since the Unix epoch as `YYYY-MM-DD HH:MM:SS.ffffff`, UTC, then `zone`, then ` BC` for a year of 0 or less. */
export const microsText = (micros: bigint, zone: string): string => {
	const days = (micros >= 0n ? micros : micros - 86_399_999_999n) / 86_400_000_000n
	const inDay = micros - days * 86_400_000_000n
	const seconds = inDay / 1_000_000n
	const [year, month, day] = civilFromDays(days)
	return `${civilText(year, month, day)} ${String(seconds / 3600n).padStart(2, "0")}:${String((seconds / 60n) % 60n).padStart(2, "0")}:${String(seconds % 60n).padStart(2, "0")}.${String(inDay % 1_000_000n).padStart(6, "0")}${zone}${year > 0n ? "" : " BC"}`
}
