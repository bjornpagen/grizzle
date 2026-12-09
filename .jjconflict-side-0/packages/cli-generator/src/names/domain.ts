import { Array as Arr, Order, Result } from "effect"
import { fixedSafeIdentifier, foldIdentifier } from "#names/fold.ts"
import type { SafeIdentifier } from "#names/fold.ts"
import { suffixedIdentifier } from "#names/plan.ts"

/**
 * The names a cli module imports by name from packages, as [name, module specifier]: the one list
 * the cli emitter writes those imports from and the names plan reserves from.
 */
export const packageImports: readonly (readonly [string, string])[] = [
	["Effect", "effect"],
	["Layer", "effect"],
	["Option", "effect"],
	["Schema", "effect"],
	["Argument", "effect/cli"],
	["Command", "effect/cli"],
	["Flag", "effect/cli"]
]

/**
 * The one namespace `domain/schemas.ts` imports, as [name, module path]: the runtime's reader library, whose
 * combinators its readers are built of. The domain emitter writes the import from it and the names plan reserves it.
 */
export const domainNamespace = ["Read", "../runtime/read.ts"] as const

/**
 * The one namespace cli and api modules import `domain/schemas.ts` under, as [name, module path]: a body or event is
 * read by `Domain.<name>`, so no domain export name enters a cli or api module's scope.
 */
export const domainSchemasNamespace = ["Domain", "../domain/schemas.ts"] as const

/**
 * The namespaces a cli module imports from the package's own modules, as [name, module path]: the runtime's and the
 * domain schemas'. The one list the cli emitter writes its imports from and the names plan reserves from. A body that
 * declares no schema is asserted by the reader library's `Read.anything`.
 */
export const runtimeNamespaces: readonly (readonly [string, string])[] = [
	["Auth", "../runtime/auth.ts"],
	["BaseUrl", "../runtime/base-url.ts"],
	["Describe", "../runtime/describe.ts"],
	domainSchemasNamespace,
	["Input", "../runtime/input.ts"],
	["Multipart", "../runtime/multipart.ts"],
	["Negotiate", "../runtime/negotiate.ts"],
	["Output", "../runtime/output.ts"],
	domainNamespace,
	["Serialize", "../runtime/serialize.ts"],
	["Sse", "../runtime/sse.ts"]
]

/**
 * The namespaces `cli/root.ts` imports besides the fixed ones, as [name, module specifier]: the `Groups` runtime
 * namespace of the lazy root, and the `Client` runtime namespace whose timeout, retry and verbose settings only the
 * root registers.
 */
export const rootNamespaceImports: readonly (readonly [string, string])[] = [
	["Client", "../runtime/client.ts"],
	["Groups", "../runtime/groups.ts"]
]

/**
 * The exports `cli/root.ts` imports under another name, as [name, export, module specifier]: Effect's `Array`, which
 * the lazy root appends with, from Effect's barrel as `Arr`, so it shadows no global.
 */
export const rootRenamedImports: readonly (readonly [string, string, string])[] = [
	["Arr", "Array", "effect"]
]

/**
 * The names every cli module imports besides its api namespaces: every package import and every namespace of the
 * package's own modules. No planned module-level name takes one.
 */
export const fixedNamespaces: ReadonlySet<string> = new Set([
	...Arr.map(packageImports, ([name]) => name),
	...Arr.map(runtimeNamespaces, ([name]) => name)
])

/**
 * The names `cli/root.ts` holds besides the fixed namespaces: its own namespace and renamed imports, the
 * `services` layer it defines, the `servers` and `security` tables it reads from
 * `api/servers.ts` and `api/security.ts`, the `credentialFiles` settings it mints once for the
 * root and the `Auth` layer, `root` (with no group to load, the root command itself), and the lazy
 * root's `table` of group loaders and its `root` function's `args` and `groups` parameters.
 */
export const rootModuleNames: ReadonlySet<string> = new Set([
	...Arr.map(rootNamespaceImports, ([name]) => name),
	...Arr.map(rootRenamedImports, ([name]) => name),
	"args",
	"credentialFiles",
	"groups",
	"root",
	"security",
	"servers",
	"services",
	"table"
])

/**
 * The names a group's cli module holds besides the fixed namespaces: the `group` command it exports, which its parent's
 * module reads as `<alias>.group`. The root module exports no `group`, so a root command keeps that name.
 */
export const groupModuleNames: ReadonlySet<string> = new Set(["group"])

/**
 * The one name `domain/schemas.ts` holds besides its exports: the `domainNamespace` it imports. Every other module
 * reads the exports through `domainSchemasNamespace`, so none shares a scope with them. Keywords, predefined types and
 * globals never get here: the fold suffixes them with `_`.
 */
const reserved: ReadonlySet<string> = new Set([domainNamespace[0]])

/** The base of a key with no letters or digits to fold. */
const unnamed = fixedSafeIdentifier("Definition")

/**
 * The export name of every schema key in `domain/schemas.ts`, the one owner of those names: the
 * names plan imports them and the domain emitter checks Effect's output against them. Keys go in
 * code-point order; each folds to Pascal case, and a fold that is reserved (`Read`, the module's
 * one import) or already taken gets the first free numeric suffix from 2. The same keys always give the same names, whatever their input
 * order.
 */
export const domainIdentifiers = (keys: Iterable<string>): ReadonlyMap<string, SafeIdentifier> => {
	const assigned = new Set<string>()
	const taken = (candidate: string): boolean => reserved.has(candidate) || assigned.has(candidate)
	const identifiers = new Map<string, SafeIdentifier>()
	for (const key of Arr.sort(Arr.dedupe([...keys]), Order.String)) {
		const folded = foldIdentifier(key, "pascal")
		const base = Result.isSuccess(folded) ? folded.success.name : unnamed
		const identifier = taken(base) ? suffixedIdentifier(base, taken) : base
		assigned.add(identifier)
		identifiers.set(key, identifier)
	}

	return identifiers
}
