import { JsonPointer } from "effect"

/**
 * The one `$ref` codec of the schema store: a reference names a key of the document-level `$defs`
 * map as the URI fragment `#/$defs/<key>`, its key escaped as a pointer token and percent-encoded
 * as a fragment, so a key holding `/`, `~`, `#`, `{` or `}` (a site's pointer, another document's
 * URI) reads back as itself.
 */
export const defsRef = (key: string): string => JsonPointer.formatUriFragment(["$defs", key])

/** The `$defs` key a `$ref` names, or `undefined` when the reference names anything else. */
export const defsKeyOf = (ref: string): string | undefined => {
	const [defs, key, ...rest] = JsonPointer.parseUriFragment(ref) ?? []

	return defs === "$defs" && rest.length === 0 ? key : undefined
}
