import { readTimestamp } from "./read-timestamp.ts"

/**
 * A JSON timestamp (`YYYY-MM-DD HH:MM:SS[.f]`, UTC with no offset; years past 9999 and ` BC` as PostgreSQL's) as
 * microseconds since the Unix epoch. A text carrying an offset is refused: JSON's timestamps are UTC by their form.
 */
export const readJsonTimestamp = (text: string): bigint => {
	if (!/ \d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?: BC)?$/.test(text)) {
		throw new RangeError(`a JSON timestamp is UTC with no offset: ${text}`)
	}
	return readTimestamp(text)
}
