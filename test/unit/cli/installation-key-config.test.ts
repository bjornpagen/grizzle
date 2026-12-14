/**
 * An installation's key as its configuration declares it (cli/config.ts configuredKeys, cli/installations.ts
 * loadedWith), with no database.
 *
 * The key is the installation's one identity, declared as the key of its entry in `installations` and never inferred
 * from its root level: a configuration that declares none is refused by name, as is one whose key the rule refuses,
 * and two installations of one library level, each under its own key, install that level in two schemas, `qti_<level>`
 * and `metis_<level>`, so neither claims the other's identity (QTI-service's ownership ruling, GRZ-2349: metis's copy
 * of pantry's levels under `metis`, distinct from PS-1280's `qti`).
 *
 * Property, against the specification spelled in the fixtures: each drawn configuration is refused exactly as it
 * says, by SettingRefused `keyless` or `key`, or admitted with each installation under its key, its directory
 * `<migrations>/<key>`, and no rendered schema shared.
 *
 * Features: no key, a key of an uppercase letter, a key of an underscore, the key pg, one key, two keys over one
 * library level.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import {
	keyConfigCase,
	type KeyConfigFeature,
	keyConfigGen
} from "#test/unit/cli/installation-key-config.fixtures.ts"

/** An installation's key as its configuration declares it refuses a configuration that declares no key or a malformed one, and installs two keys over one library level apart. */
export const anInstallationsKeyAsItsConfigurationDeclaresItRefusesNoKeyOrAMalformedOneAndInstallsTwoKeysOverOneLevelApart =
	property.exhaust(finite(keyConfigGen), {
		box: "every drawn configuration: no key, three refused keys, one key, two keys over one level",
		needs: {},
		situations: [
			"no key",
			"a key of an uppercase letter",
			"a key of an underscore",
			"the key pg",
			"one key",
			"two keys over one library level"
		] satisfies ReadonlyArray<Reached<KeyConfigFeature>>,
		check: (_, c: Case<KeyConfigFeature>) => (f) => keyConfigCase(f, c),
		oracle: {
			kind: "specification",
			name: "a declared key per installation, by its rule; <key>_<level> for every level"
		},
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/cli/config.ts",
				original: "	return Arr.isArrayNonEmpty(read)\n		? Result.succeed(read)",
				replacement:
					"	return Arr.isArrayNonEmpty(read) || true\n		? Result.succeed(read as never)",
				why: "A configuration of no key is admitted; the property fails at no key."
			},
			{
				file: "packages/grizzle/src/cli/config.ts",
				original: "		const key = parseInstallationKey(text)",
				replacement: '		const key = parseInstallationKey(text.toLowerCase().replaceAll("_", ""))',
				why: "A key the rule refuses is read as another one, the identity inferred; the property fails at an uppercase letter."
			}
		]
	})
