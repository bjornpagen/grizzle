import { isComponentName } from "#model/brands.ts"
import type { DocumentUri } from "#model/brands.ts"
import type { Origin } from "#model/entities.ts"
import { pointerTokens } from "#model/pointer.ts"

/**
 * The string form of a canonical key, used as a map key.
 */
export const keyOf = (key: Origin): string => `${key.document}#${key.pointer}`

/**
 * The `$defs` key a schema target is lifted under (design 2.2 SchemaStore key rule). A target at
 * `#/components/schemas/<n>` in the entry document uses `<n>`; any other target uses its pointer,
 * which starts with `/` and so never equals a component name. A component name outside the CMP-13
 * pattern also uses its pointer, so two targets never share a key.
 */
export const defsKey = (entry: DocumentUri, key: Origin): string => {
	if (key.document !== entry) {
		return keyOf(key)
	}

	const [components, schemas, name, ...rest] = pointerTokens(key.pointer)
	const isComponent =
		components === "components" &&
		schemas === "schemas" &&
		name !== undefined &&
		rest.length === 0 &&
		isComponentName(name)

	return isComponent ? name : key.pointer
}
