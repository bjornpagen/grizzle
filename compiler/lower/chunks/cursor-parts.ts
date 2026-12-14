import { arrayElements } from "./array-elements.ts"

/** A page cursor's key columns' texts (cursorOf's inverse); a cursor that is no UTF-8 array literal throws. */
export const cursorParts = (cursor: string): ReadonlyArray<string> =>
	arrayElements(
		new TextDecoder("utf-8", { fatal: true }).decode(
			Uint8Array.fromBase64(cursor, { alphabet: "base64url" })
		)
	)
