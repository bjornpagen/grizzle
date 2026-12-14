/** What the property of installation-key-config.test.ts reads: its configurations and its case. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Exit, Record as Rec, String as Str } from "effect"
import { resolveConfig } from "#cli/config.ts"
import { loadedConfig } from "#cli/installations.ts"
import { conversionOf } from "#compiler/core/identity.ts"
import { defineConfig } from "#index.ts"
import { Reports, Work } from "#test/support/agreement/changeset-schema.ts"
import { offlineOwner } from "#test/support/pg/cli/support.ts"

/** A drawn configuration's installations and what the specification says of them. */
export type KeyConfigFeature =
	| "no key"
	| "a key of an uppercase letter"
	| "a key of an underscore"
	| "the key pg"
	| "one key"
	| "two keys over one library level"

/** One installation's module: Work's levels topped by Reports, no login. */
const module = () => Promise.resolve({ schema: Reports, logins: [] })

/** The installations setting each feature draws. */
const settings: Readonly<
	Record<KeyConfigFeature, Readonly<Record<string, () => Promise<unknown>>>>
> = {
	"no key": {},
	"a key of an uppercase letter": { Qti: module },
	"a key of an underscore": { qti_app: module },
	"the key pg": { pg: module },
	"one key": { qti: module },
	"two keys over one library level": { qti: module, metis: module }
}

export const keyConfigGen: Gen<KeyConfigFeature> = element([
	"no key",
	"a key of an uppercase letter",
	"a key of an underscore",
	"the key pg",
	"one key",
	"two keys over one library level"
] as const)

/** The refusal the specification expects, by SettingRefused's fault, or the installations' keys where it admits. */
const expected = (f: KeyConfigFeature) => {
	switch (f) {
		case "no key":
			return { kind: "refused", fault: "keyless" } as const
		case "a key of an uppercase letter":
		case "a key of an underscore":
		case "the key pg":
			return { kind: "refused", fault: "key" } as const
		case "one key":
		case "two keys over one library level":
			return { kind: "admitted", keys: Rec.keys(settings[f]) } as const
	}
}

/**
 * A configuration is refused by name where it declares no installation key or one the key's rule refuses, and is
 * otherwise read with each installation under its key: every level of it in `<key>_<level>`, so two installations of
 * one library level install it in two schemas, never one identity inferred from the level.
 */
export const keyConfigCase = (f: KeyConfigFeature, c: Case<KeyConfigFeature>) =>
	Effect.gen(function* () {
		c.note(f)
		const config = defineConfig({
			installations: settings[f] as never,
			migrations: "migrations",
			rolePrefixBytes: 0,
			planAdvice: "pinned",
			connection: Effect.succeed(offlineOwner)
		})
		const read = yield* resolveConfig(config, "/config/grizzle.config.ts").pipe(
			Effect.flatMap(loadedConfig),
			Effect.exit
		)
		const want = expected(f)
		if (want.kind === "refused") {
			assert.ok(Exit.isFailure(read), `${f} is refused`)
			const failure = Exit.findErrorOption(read)
			assert.ok(failure._tag === "Some", `${f} fails with a CliError`)
			const reason = failure.value.reason
			assert.equal(reason._tag, "SettingRefused", `${f} is refused as a setting`)
			assert.ok(
				reason._tag === "SettingRefused" && reason.fault.kind === want.fault,
				`${f} names ${want.fault}`
			)
			return
		}
		assert.ok(Exit.isSuccess(read), `${f} is admitted`)
		const loaded = read.value
		const keys: ReadonlyArray<string> = Arr.map(loaded.schemas, (s): string => s.key)
		assert.deepEqual(keys, [...want.keys], "each installation under its declared key")
		for (const s of loaded.schemas) {
			assert.ok(
				Str.endsWith(`/migrations/${s.key}`)(s.directory),
				"its migrations directory is its key's"
			)
		}
		const rendered = Arr.flatMap(loaded.schemas, (s) =>
			Arr.map([Work.name, Reports.name], (level) => `${s.key}_${conversionOf(level)}`)
		)
		assert.equal(new Set(rendered).size, rendered.length, "no two installations share a schema")
	})
