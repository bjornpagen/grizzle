import { quotedItem } from "./quoted-item.ts"

/** A composite literal of text-format fields, every field quoted (a key's text, a row's input). */
export const compositeLiteral = (fields: ReadonlyArray<string>): string =>
	`(${fields.map(quotedItem).join(",")})`
