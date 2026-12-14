/** The installation keys tests declare (core/identity.ts InstallationKey), in a module of its own that imports no other
 * test support, so every test module reads it whatever the order its modules load in. */

import { Formatter } from "effect"
import {
	type InstallationKey,
	installationKeyFaultText,
	parseInstallationKey
} from "#compiler/core/identity.ts"

/** An installation key a test declares (core/identity.ts parseInstallationKey): one the rule refuses is a defect of the
 * test. */
export const parsedKey = (key: string): InstallationKey => {
	const parsed = parseInstallationKey(key)
	if (!parsed.ok) {
		throw new Error(
			`the test names the installation key ${Formatter.format(key)}, which the rule refuses: ${installationKeyFaultText(parsed.error)}`
		)
	}
	return parsed.value
}

/** The key of every installation a test makes with no database. */
export const testKey: InstallationKey = parsedKey("t")
