import { type InstallationKey, readInstallationKey } from "@bjornpagen/grizzle-schema/installation"
import { assert } from "@bjornpagen/testing/assert"

/** `text` as an installation's key, the fixed key a test describes its fixture under; a malformed one fails the test. */
export const installationKey = (text: string): InstallationKey => {
	const read = readInstallationKey(text)
	return read.kind === "key" ? read.key : assert.fail(read.message)
}
