/**
 * An installation's declared key: the key of its entry in grizzle.config.ts's record, `[a-z][a-z0-9]*`, at most 53
 * bytes, neither `pg` nor `grizzle` (whose names PostgreSQL and grizzle hold). It names the installation to every
 * other: a consumer role's and an import's installation, an interface's, and a compile input's own (desc.ts
 * CompileInput). The one rule, read here alone: the command line's configuration reader, descOf, the wire reader and
 * the schema API's export and import builders all ask it.
 */

import { regex } from "arkregex"

const keySpelling = regex("^[a-z][a-z0-9]*$")

/** The rule, as every refusal of a malformed key states it. */
export const installationKeyRule = "[a-z][a-z0-9]*, at most 53 bytes, neither pg nor grizzle"

/** Whether `text` is an installation's key. */
export const isInstallationKey = (text: string): boolean =>
	keySpelling.test(text) && text.length <= 53 && text !== "pg" && text !== "grizzle"

/** The brand only readInstallationKey sets, so an InstallationKey is a key the rule admitted. */
const admitted: unique symbol = Symbol("grizzle.installationKey")

/** A text the rule admitted, as readInstallationKey alone makes one. */
export interface InstallationKey {
	readonly text: string
	readonly [admitted]: true
}

export type InstallationKeyRead =
	| { readonly kind: "key"; readonly key: InstallationKey }
	| { readonly kind: "refused"; readonly code: "GZ0103"; readonly message: string }

/** `text` as an installation's key, or its refusal (GZ0103) naming it and the rule. */
export const readInstallationKey = (text: string): InstallationKeyRead =>
	isInstallationKey(text)
		? { kind: "key", key: { text, [admitted]: true } }
		: {
				kind: "refused",
				code: "GZ0103",
				message: `${JSON.stringify(text)} is no installation key: ${installationKeyRule}`
			}
