import { quotedItem } from "./quoted-item.ts"

/**
 * A sum value's composite literal: its tag, then a NULL slot (an empty unquoted field) for each field of the arms
 * before its own, its own fields, and a NULL slot for each field of the arms after it.
 */
export const sumLiteral = (
	tag: string,
	before: number,
	fields: ReadonlyArray<string>,
	after: number
): string =>
	`(${[quotedItem(tag), ...Array.from({ length: before }, () => ""), ...fields.map(quotedItem), ...Array.from({ length: after }, () => "")].join(",")})`
