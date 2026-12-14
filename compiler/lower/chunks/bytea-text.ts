/** Bytes as bytea's text form (`\x` hex), for a key, a cursor or a field of a literal. */
export const byteaText = (bytes: Uint8Array): string => `\\x${bytes.toHex()}`
