/** A uuid's binary form from its hyphenated text (isUuid): its 16 bytes. */
export const binaryUuid = (value: string): Uint8Array =>
	Uint8Array.fromHex(value.replaceAll("-", ""))
