import { arrayLiteral } from "./array-literal.ts"
import { utf8Bytes } from "./utf8-bytes.ts"

/** A page cursor: its key columns' texts, base64url of their array literal's UTF-8 (opaque and URL-safe). */
export const cursorOf = (texts: ReadonlyArray<string>): string =>
	utf8Bytes(arrayLiteral(texts)).toBase64({ alphabet: "base64url", omitPadding: true })
