/** A bool's binary form: one byte, 1 or 0. */
export const binaryBool = (value: boolean): Uint8Array => Uint8Array.of(value ? 1 : 0)
