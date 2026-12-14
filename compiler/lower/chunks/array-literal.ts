import { quotedItem } from "./quoted-item.ts"

/** A one-dimensional array literal of text-format elements, every element quoted. */
export const arrayLiteral = (elements: ReadonlyArray<string>): string =>
	`{${elements.map(quotedItem).join(",")}}`
