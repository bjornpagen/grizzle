import { dictionary } from "@bjornpagen/testing/dictionary"

/** The characters a declared name is spelled in, which a route's segments hold: letters, digits and the underscore. */
export const segmentCharacters = dictionary(["a", "z", "A", "Z", "0", "9", "_"] as const)

/**
 * The forms a request's target is drawn in: origin-form, a path after one slash; a path after two, whose first
 * segment an authority's resolution would read as a host; and absolute-form, after a scheme and a host.
 */
export const targetForms = dictionary(["path", "authority", "absolute"] as const)
