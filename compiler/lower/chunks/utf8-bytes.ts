/** A well-formed text's UTF-8 bytes: a text field's binary form in a PGCOPY stream, and a cursor's bytes. */
export const utf8Bytes = (text: string): Uint8Array => new TextEncoder().encode(text)
