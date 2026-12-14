/** An item of an array or composite literal, quoted so it never reads as NULL, its `\` and `"` escaped. */
export const quotedItem = (item: string): string =>
	`"${item.replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`
