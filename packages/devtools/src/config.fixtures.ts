import { element, finite } from "@bjornpagen/testing/gen"
import { Record } from "effect"

/** A toolchain.config.ts's written value that decodes: every key Toolchain holds, each empty. */
const WHOLE = {
	rejected: { rules: {}, diagnostics: {} },
	exceptions: [],
	effectFree: [],
	packs: {},
	bannedPackages: [],
	assertionModules: [],
	schemaModules: []
} as const

/** A key of a written toolchain. */
type Key = keyof typeof WHOLE

const KEYS = [
	"rejected",
	"exceptions",
	"effectFree",
	"packs",
	"bannedPackages",
	"assertionModules",
	"schemaModules"
] as const satisfies ReadonlyArray<Key>

/** What a written toolchain gets wrong: nothing, a key left out, a key holding a number (which no key holds), or a
 * rejected rule whose reason is empty. */
type Fault =
	| Readonly<{ kind: "none" }>
	| Readonly<{ kind: "missing"; key: Key }>
	| Readonly<{ kind: "ill-typed"; key: Key }>
	| Readonly<{ kind: "empty reason" }>

const KINDS = ["none", "missing", "ill-typed", "empty reason"] as const

/** Every fault: none, each key left out, each key ill-typed, and an empty reason. */
export const toolchainFaults = finite((source): Fault => {
	const kind = source.draw(element(KINDS))
	switch (kind) {
		case "none":
		case "empty reason":
			return { kind }
		case "missing":
		case "ill-typed":
			return { kind, key: source.draw(element(KEYS)) }
	}
})

/** The rule whose reason an "empty reason" fault leaves empty. */
const RULE = "eslint/no-with"

/** The value a toolchain.config.ts with the fault writes. */
export const writtenOf = (fault: Fault): Readonly<Record<string, unknown>> => {
	switch (fault.kind) {
		case "none":
			return WHOLE
		case "missing":
			return Record.remove(WHOLE, fault.key)
		case "ill-typed":
			return { ...WHOLE, [fault.key]: 1 }
		case "empty reason":
			return { ...WHOLE, rejected: { rules: { [RULE]: "" }, diagnostics: {} } }
	}
}

/** Where the decoder finds the fault, as its message names the path: the key's, or the empty reason's beneath
 * rejected.rules. */
export const pathOf = (
	fault: Readonly<{ kind: "missing" | "ill-typed"; key: Key }> | Readonly<{ kind: "empty reason" }>
): string =>
	fault.kind === "empty reason" ? `at ["rejected"]["rules"]["${RULE}"]` : `at ["${fault.key}"]`
