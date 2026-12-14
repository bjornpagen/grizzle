import { regex } from "arkregex"
import { Formatter, Option, String as Str } from "effect"
import { Hex } from "effect/encoding"
import {
	installationKeyFaultText,
	maxIdentifierBytes,
	parseInstallationKey
} from "#compiler/core/identity.ts"
/** Lowercase ASCII letter words joined by single underscores: a schema label, and a role name roleName takes. */
const word = regex("^[a-z]+(?:_[a-z]+)*$")

/**
 * The lead every allocated installation key starts with, the substrate's own, as `gz_` leads the names of its
 * databases. No key grizzle refuses starts with it (core/identity.ts parseInstallationKey: not `pg`, not `grizzle`).
 */
const allocationLead = "gz"

/**
 * An allocated installation key: the lead (allocationLead), the allocating pid in base 36, five digits, 32 random bits
 * in base 36, seven digits, and the allocation's number in base 36: `[a-z][a-z0-9]*`, no `_`, so it is an installation key
 * (core/identity.ts InstallationKey) and every name the installation makes under it, each client schema
 * `<key>_<level>`, each role `<key>_<level>__<name>`, each role a test names `<key>__<name>`, starts with `<key>_`,
 * and its internals schema is `__grizzle_<key>`. Base 36 keeps it short: a fixture's own level and login names fit
 * PostgreSQL's 63 bytes after it.
 */
const allocation = regex("^gz([0-9a-z]{5})[0-9a-z]{7}[0-9a-z]+(?:_|$)")

/** The installation key an allocated name starts with, read off a name `<key>_...` or `__grizzle_<key>`. */
const allocationIn = regex("^(?:__grizzle_)?(gz[0-9a-z]{13,})(?:_|$)")

/**
 * A template's allocation (templateSchemaName): the template lead, the template's digest in decimal, `x`, then a label's
 * letters. It holds no pid, so allocatingPid reads none off it and the sweep of ended processes spares every name under
 * it: the installation of a template database outlives the process that built it.
 */
const templateAllocation = regex("^gt[0-9]+x[a-z]+(?:_|$)")

/** 32 random bits, from the platform's Web Crypto, as seven base-36 digits. */
const random32 = (): string =>
	Str.padStart(7, "0")((crypto.getRandomValues(new Uint32Array(1))[0] ?? 0).toString(36))

/**
 * `bytes` random bytes from the platform's Web Crypto, as lowercase hex, two digits a byte: the random bits of a name a
 * test mints, which keep a reused pid's names apart.
 */
export const randomHex = (bytes: number): string =>
	Hex.encode(crypto.getRandomValues(new Uint8Array(bytes)))

/** The label of an allocation a test names by no label of its own: a label is no part of a key, kept for its callers. */
export const defaultSchemaLabel = "gzs"

/**
 * Unique, cluster-safe installation keys for test installations.
 *
 * Roles are cluster-wide and several test processes share one cluster, so every pg or schedules test allocates a unique
 * key, which its fixture is installed under by its own declared level names, and every schema and role the installation
 * or the test creates starts with rolePrefix(key). `allocationNumber` is the allocation's number, which its substrate
 * counts, so no two allocations of one substrate share a key. The label names what the allocation is for in a test and
 * is no part of the key, whose length every fixture's names share.
 */
export const uniqueSchemaName = (label: string, allocationNumber: number): string => {
	if (!word.test(label)) {
		throw new Error(`schema label ${Formatter.format(label)} is not a lowercase letter word`)
	}
	const name = `${allocationLead}${Str.padStart(5, "0")(process.pid.toString(36))}${random32()}${allocationNumber.toString(36)}`
	assertKey(name)
	return name
}

/**
 * The installation key of exactly `bytes` bytes under the allocation `allocated`: the letter `k` to the length, so it is
 * still a key and still the allocation's, which the sweep reads its pid off.
 */
export const schemaNameOfLength = (allocated: string, bytes: number): string => {
	const room = bytes - Buffer.byteLength(allocated, "utf8")
	if (room < 0) {
		throw new Error(`the allocation ${allocated} leaves no room for a key of ${bytes} bytes`)
	}
	const name = `${allocated}${Str.repeat(room)("k")}`
	assertKey(name)
	return name
}

/**
 * The installation key a template's build allocates under `label` (substrate.ts templateAllocations): `gt`, the
 * template's digest in decimal (`digest`, templates.ts templateDigest), `x` and the label's letters, so the same
 * template on any member, built by any worker, allocates the same keys, and a worker that never built it derives them:
 * its installation's key, its owner login and every role under them. One build allocates a label once.
 */
export const templateSchemaName = (digest: string, label: string): string => {
	if (!word.test(label)) {
		throw new Error(`schema label ${Formatter.format(label)} is not a lowercase letter word`)
	}
	const name = `gt${digest}x${Str.replaceAll("_", "")(label)}`
	if (!templateAllocation.test(name)) {
		throw new Error(`template digest ${Formatter.format(digest)} is no run of decimal digits`)
	}
	assertKey(name)
	return name
}

/**
 * The names a template's installation is made under and every worker derives from its digest (templateSchemaName): the
 * installation's schema, labelled `install`, every other schema its install allocates by a label of its own (`labelled`,
 * as the build's substrate allocates it, substrate.ts templateAllocations), for an installation of several schemas,
 * and its owner login's role, `<owner allocation>__login`, which a template build's substrate gives its one owner login.
 */
export interface TemplateNames {
	readonly schema: string
	readonly labelled: (label: string) => string
	readonly ownerLogin: string
}

/** The names of the template of digest `digest` (TemplateNames). */
export const templateNames = (digest: string): TemplateNames => ({
	schema: templateSchemaName(digest, "install"),
	labelled: (label) => templateSchemaName(digest, label),
	ownerLogin: roleName(templateSchemaName(digest, "owner"), "login")
})

/**
 * The process that allocated a uniqueSchemaName schema, read off any name the door minted under it with the allocation
 * as its prefix, or a role roleName names under it; none for any other name, a decoder login's at its stem among them,
 * `__live_<digest>`, which names no allocation (core/identity.ts identity.liveSource): the sweep finds that one by the
 * name its allocation derives (shared.ts), which drops what a dead process left behind.
 */
export const allocatingPid = (name: string): Option.Option<number> =>
	Option.map(Option.fromNullishOr(allocation.exec(allocationOfName(name))?.[1]), (pid) =>
		Number.parseInt(pid, 36)
	)

/** The allocated key a name of it starts with, `<key>_...` or `__grizzle_<key>`, or the name itself where none does. */
const allocationOfName = (name: string): string => allocationIn.exec(name)?.[1] ?? name

/** The allocated key a name of it starts with, `<key>_...` or `__grizzle_<key>`: none for a name of no allocation. */
export const allocationKeyOf = (name: string): Option.Option<string> =>
	Option.fromNullishOr(allocationIn.exec(name)?.[1])

/** A role a test creates under an allocated `schema`: `<schema>__<name>`, which starts with rolePrefix(schema). */
export const roleName = (schema: string, name: string): string => {
	if (!allocation.test(schema) && !templateAllocation.test(schema)) {
		throw new Error(`schema name ${Formatter.format(schema)} is no allocated name`)
	}
	if (!word.test(name)) {
		throw new Error(`role name ${Formatter.format(name)} is not a lowercase letter word`)
	}
	const full = `${schema}__${name}`
	assertIdentifier(full)
	return full
}

/**
 * An owner login's role (substrate.ts ownerLogin): `<allocation>__login` under an allocation of its own, labelled
 * `owner`, so no schema's roles share its prefix and the sweep reads its process off it as off any test role.
 */
export const ownerLoginName = (allocationNumber: number): string =>
	roleName(uniqueSchemaName("owner", allocationNumber), "login")

/** The prefix every role and schema that belongs to an allocated `schema` starts with, but the installed schema, which
 * is the allocation itself: each login's and role's PostgreSQL role, each role's schema, and each role a test names
 * under it. */
export const rolePrefix = (schema: string): string => `${schema}_`

/** `name`, a plain lowercase identifier of at most `bytes` bytes, `what` it is, or a thrown refusal. */
const assertPlain = (name: string, bytes: number, what: string): void => {
	if (!regex("^[a-z_][a-z0-9_]*$").test(name)) {
		throw new Error(`${Formatter.format(name)} is not a plain lowercase identifier`)
	}
	if (Buffer.byteLength(name, "utf8") > bytes) {
		throw new Error(`${Formatter.format(name)} exceeds the ${bytes} bytes ${what}`)
	}
}

/** A role's or an object's name: within maxIdentifierBytes, which PostgreSQL would cut it short past. */
export const assertIdentifier = (name: string): void =>
	assertPlain(name, maxIdentifierBytes, "an identifier holds, and would be truncated")

/** An installation key (core/identity.ts parseInstallationKey): one the rule refuses is a defect of the substrate. */
const assertKey = (name: string): void => {
	const parsed = parseInstallationKey(name)
	if (!parsed.ok) {
		throw new Error(installationKeyFaultText(parsed.error))
	}
}
