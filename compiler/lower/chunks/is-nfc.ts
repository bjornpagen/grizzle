/** Whether a text is well-formed (no lone surrogate) and its own NFC: never normalized, only refused. */
export const isNfc = (text: string): boolean =>
	text.isWellFormed() && text.normalize("NFC") === text
