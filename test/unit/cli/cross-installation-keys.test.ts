/**
 * An installation is its configuration's key, and reads no other (cli/installations.ts loadedWith, crossedLogin): a
 * login, role or workload one installation's module lists over a level of another installation's root value is refused
 * as CrossInstallation naming both keys, where the configuration keys its installations, before any statement is
 * compiled; an installation's own, or one module's under two keys, is admitted. Two installations whose roots share a
 * name, or a name and their content, are two by their values and keys, never one by their names.
 *
 * Property, against the specification spelled in the fixtures (expected): each case is admitted or refused exactly as
 * it says.
 *
 * Box, exhausted: each installation's own login; a login over another installation's root of its name and other
 * content; a login, and a workload, over another installation's root of its name and its content; one module under two
 * keys.
 */

import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import {
	type KeyCase,
	keyCase,
	keyCaseGen,
	keyCases
} from "#test/unit/cli/cross-installation-keys.fixtures.ts"

/** A login, role or workload over another installation's root is refused as CrossInstallation naming both keys. */
export const aLoginOrWorkloadOverAnotherInstallationsRootIsRefusedNamingBothKeysWhateverTheRootsNames =
	property.exhaust(finite(keyCaseGen), {
		box: "own logins; a login over another key's root of its name; a login and a workload over another key's root of its name and content; one module under two keys",
		needs: {},
		situations: keyCases,
		check: (_, c: Case<KeyCase>) => (f) => keyCase(f, c),
		oracle: {
			kind: "specification",
			name: "an installation is its key: what one lists over another key's root value is refused naming both keys"
		},
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/cli/installations.ts",
				original: "\t\tif (Option.isSome(crossed)) {\n",
				replacement: "\t\tif (Option.isSome(crossed) && false) {\n",
				why: "A login over another installation's root of its name and content admitted into home, its programs compiled against home's tables as away's."
			},
			{
				file: "packages/grizzle/src/cli/installations.ts",
				original: "\t\treturn Arr.some(own, (r) => r.root === root)\n",
				replacement: "\t\treturn Arr.some(own, (r) => sameLevel(r.root, root))\n",
				why: "Two installations whose roots share a name and content read as one by content: another key's login admitted, its key unnamed."
			}
		]
	})
