/**
 * The toolchain's decoding (src/config.ts toolchain): a toolchain.config.ts's written value that holds every key
 * Toolchain holds, each well typed, is the value `toolchain` returns; one that leaves a key out, holds one ill-typed
 * or holds an ill-typed member of one throws as the file is loaded, naming toolchain.config.ts and the key's path,
 * before any tool reads it (as the preset read `.length` of a missing schemaModules and threw a TypeError naming
 * neither). Oracle: the specification, Toolchain's keys and their schemas.
 */
import { assert } from "@bjornpagen/testing/assert"
import { property } from "@bjornpagen/testing/property"
import { Effect, Predicate, String as Str } from "effect"
import { pathOf, toolchainFaults, writtenOf } from "#config.fixtures.ts"
import { CONFIG_FILE, toolchain } from "#config.ts"

export const aToolchainIsDecodedAsItsFileLoads = property.exhaust(toolchainFaults, {
	box: "the whole toolchain, each key of it left out, each key ill-typed, and a rejected rule with an empty reason",
	needs: {},
	situations: [],
	check: () => (fault) =>
		Effect.sync(() => {
			const written = writtenOf(fault)
			const load = (): unknown =>
				// @ts-expect-error a written value of no Toolchain type is refused by type: only a file loaded without a typecheck hands one to toolchain
				toolchain(written)
			switch (fault.kind) {
				case "none": {
					assert.deepEqual(load(), written, "a whole toolchain is the value its file wrote")
					return
				}
				case "missing":
				case "ill-typed":
				case "empty reason": {
					const at = pathOf(fault)
					assert.throws(
						load,
						(error) =>
							Predicate.isError(error) &&
							Str.includes(CONFIG_FILE)(error.message) &&
							Str.includes(at)(error.message),
						"a toolchain that does not decode is refused naming its file and the key's path"
					)
					return
				}
			}
		}),
	oracle: { kind: "specification", name: "Toolchain's keys, each through its schema" },
	kept: [],
	kills: [
		{
			file: "packages/devtools/src/config.ts",
			original:
				'\tconst decoded = Schema.decodeUnknownResult(ToolchainSchema)(config, { errors: "all" })',
			replacement:
				'\tconst decoded = Schema.decodeUnknownResult(Schema.Unknown)(config, { errors: "all" })',
			why: "toolchain is the identity again, as it was: a toolchain leaving out schemaModules loads, and the preset throws a TypeError reading its length; every refused case fails."
		}
	]
})
