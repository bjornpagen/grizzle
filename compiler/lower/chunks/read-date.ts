import { readCivil } from "./read-civil.ts"

/** A date's text as date_out prints it under DateStyle ISO (years past 9999 and BC among them) as days since the Unix epoch. */
export const readDate = (cell: string): number => {
	const read = /^(\d{4,})-(\d{2})-(\d{2})( BC)?$/.exec(cell)
	if (read === null) {
		throw new RangeError(`not an ISO date: ${cell}`)
	}
	const [, year = "", month = "", day = "", era = ""] = read
	return Number(readCivil(year, month, day, era, cell))
}
