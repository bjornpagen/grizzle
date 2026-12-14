/** Whether a text is a uuid in uuid_out's one spelling: lower-case hex, hyphenated 8-4-4-4-12. */
export const isUuid = (text: string): boolean =>
	/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(text)
