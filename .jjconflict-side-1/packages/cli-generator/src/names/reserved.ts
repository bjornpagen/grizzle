import { Array as Arr } from "effect"

/** A flag Effect negates as `no-<name>` (a boolean) or one that takes a value. */
type Arity = "boolean" | "valued"

/** Effect's built-in global flags a generated CLI keeps, with their one-letter forms; built-ins negate on their long names only. */
const builtInFlags = [
	{ arity: "valued", name: "completions" },
	{ arity: "valued", name: "h" },
	{ arity: "boolean", name: "help" },
	{ arity: "valued", name: "log-level" },
	{ arity: "valued", name: "v" },
	{ arity: "boolean", name: "version" }
] as const satisfies ReadonlyArray<{ readonly arity: Arity; readonly name: string }>

/**
 * The runtime's own flags, the one roster (design 4.4): each one's name, its arity, and where the generated CLI holds
 * it: in a command's config beside its planned flags and positionals, under its key (`--body` and `--body-file` when
 * the command takes a body, `--content-type` when the operator chooses the body's media type, `--accept` when the
 * responses offer several, `--follow` when a stream may be followed past its ready event), or among the root
 * command's settings, every command's.
 */
const runtimeFlags = [
	{ arity: "valued", held: { _tag: "Command", key: "accept" }, name: "accept" },
	{ arity: "boolean", held: { _tag: "Root" }, name: "allow-credentials-for-base-url" },
	{ arity: "valued", held: { _tag: "Root" }, name: "base-url" },
	{ arity: "valued", held: { _tag: "Command", key: "body" }, name: "body" },
	{ arity: "valued", held: { _tag: "Command", key: "bodyFile" }, name: "body-file" },
	{ arity: "valued", held: { _tag: "Command", key: "contentType" }, name: "content-type" },
	{ arity: "boolean", held: { _tag: "Root" }, name: "describe" },
	{ arity: "boolean", held: { _tag: "Root" }, name: "dry-run" },
	{ arity: "valued", held: { _tag: "Root" }, name: "error-format" },
	{ arity: "boolean", held: { _tag: "Command", key: "follow" }, name: "follow" },
	{ arity: "boolean", held: { _tag: "Root" }, name: "force" },
	{ arity: "valued", held: { _tag: "Root" }, name: "idle-timeout" },
	{ arity: "valued", held: { _tag: "Root" }, name: "max-record-bytes" },
	{ arity: "valued", held: { _tag: "Root" }, name: "output" },
	{ arity: "boolean", held: { _tag: "Root" }, name: "raw" },
	{ arity: "valued", held: { _tag: "Root" }, name: "retries" },
	{ arity: "boolean", held: { _tag: "Root" }, name: "retry-unsafe" },
	{ arity: "valued", held: { _tag: "Root" }, name: "server" },
	{ arity: "valued", held: { _tag: "Root" }, name: "server-variable" },
	{ arity: "valued", held: { _tag: "Root" }, name: "timeout" },
	{ arity: "boolean", held: { _tag: "Root" }, name: "verbose" }
] as const satisfies ReadonlyArray<{
	readonly arity: Arity
	readonly held: { readonly _tag: "Command"; readonly key: string } | { readonly _tag: "Root" }
	readonly name: string
}>

/** A config key a command's config gives one of the runtime's own flags (`runtimeFlags`). */
export type RuntimeFlagKey = Extract<
	(typeof runtimeFlags)[number]["held"],
	{ readonly _tag: "Command" }
>["key"]

/**
 * The config keys the runtime's own flags hold in a command's config: no planned flag or positional of a command takes
 * one, so its config object never states a key twice.
 */
export const runtimeFlagKeys: ReadonlySet<string> = new Set(
	Arr.flatMap(runtimeFlags, ({ held }) => (held._tag === "Command" ? [held.key] : []))
)

/**
 * Flag names a specification may not claim (design 4.4): Effect's built-in flags, the runtime's
 * flags (including those not yet emitted, so later milestones rename nothing) and every
 * `no-<boolean>` negation, since Effect negates every boolean flag and throws on a duplicate. Flags and commands are two
 * namespaces: a `--flag` token and a command token never meet in effect/cli's parsing, and negation exists only for
 * flags, so these names are held against body, parameter and credential flags only, never against a group or command
 * name. `<scheme>-file` flags depend on the specification and are not listed here.
 */
export const reservedFlagNames: ReadonlySet<string> = new Set(
	Arr.flatMap([...builtInFlags, ...runtimeFlags], ({ arity, name }) =>
		arity === "boolean" ? [name, `no-${name}`] : [name]
	)
)

/**
 * Group and command names a specification may not claim (design 4.4): the words an operator types
 * for the CLI's own help, version and completions. They are held against group and command names
 * only; an operation that folds to a runtime flag's name, such as `follow` or `timeout`, is a
 * command like any other.
 */
export const reservedCommandNames: ReadonlySet<string> = new Set(["completions", "help", "version"])

/**
 * The reserved environment names after `<PREFIX>_` (design 4.4). The per-scheme mutual TLS
 * names `<PREFIX>_<SCHEME>_CERT|KEY|CA` depend on the specification and are not listed here.
 */
export const reservedEnvSuffixes: readonly string[] = [
	"BASE_URL",
	"ERROR_FORMAT",
	"IDLE_TIMEOUT",
	"TIMEOUT"
]

/**
 * The words no binding may be named (Identifier): ECMAScript's reserved and strict-mode words, its literals, and
 * `arguments`, `eval` and `undefined`.
 */
export const reservedWords: ReadonlySet<string> = new Set([
	"arguments",
	"await",
	"break",
	"case",
	"catch",
	"class",
	"const",
	"continue",
	"debugger",
	"default",
	"delete",
	"do",
	"else",
	"enum",
	"eval",
	"export",
	"extends",
	"false",
	"finally",
	"for",
	"function",
	"if",
	"implements",
	"import",
	"in",
	"instanceof",
	"interface",
	"let",
	"new",
	"null",
	"package",
	"private",
	"protected",
	"public",
	"return",
	"static",
	"super",
	"switch",
	"this",
	"throw",
	"true",
	"try",
	"typeof",
	"undefined",
	"var",
	"void",
	"while",
	"with",
	"yield"
])

/**
 * Words generated identifiers must not take (design 4.4): every reserved word (reservedWords), and ECMAScript's
 * contextual words, TypeScript keywords and predefined type names, CommonJS names, and the JavaScript globals that
 * schema names commonly fold to.
 */
export const reservedIdentifiers: ReadonlySet<string> = new Set([
	...reservedWords,
	"abstract",
	"accessor",
	"AggregateError",
	"any",
	"Array",
	"ArrayBuffer",
	"as",
	"assert",
	"asserts",
	"async",
	"Atomics",
	"BigInt",
	"bigint",
	"BigInt64Array",
	"BigUint64Array",
	"Boolean",
	"boolean",
	"DataView",
	"Date",
	"declare",
	"Error",
	"EvalError",
	"exports",
	"Float32Array",
	"Float64Array",
	"from",
	"Function",
	"get",
	"global",
	"globalThis",
	"infer",
	"Infinity",
	"Int16Array",
	"Int32Array",
	"Int8Array",
	"Intl",
	"intrinsic",
	"is",
	"JSON",
	"keyof",
	"Map",
	"Math",
	"module",
	"namespace",
	"NaN",
	"never",
	"Number",
	"number",
	"Object",
	"object",
	"of",
	"Omit",
	"out",
	"override",
	"Partial",
	"Pick",
	"Promise",
	"Proxy",
	"RangeError",
	"Readonly",
	"readonly",
	"Record",
	"ReferenceError",
	"Reflect",
	"RegExp",
	"require",
	"Required",
	"satisfies",
	"Set",
	"set",
	"SharedArrayBuffer",
	"String",
	"string",
	"Symbol",
	"symbol",
	"SyntaxError",
	"type",
	"TypeError",
	"Uint16Array",
	"Uint32Array",
	"Uint8Array",
	"Uint8ClampedArray",
	"unique",
	"unknown",
	"URIError",
	"URL",
	"URLSearchParams",
	"WeakMap",
	"WeakRef",
	"WeakSet"
])

/**
 * Windows device names, upper case; a file segment is compared case-insensitively.
 */
export const windowsDeviceNames: ReadonlySet<string> = new Set([
	"AUX",
	"CON",
	"NUL",
	"PRN",
	...Array.from({ length: 10 }, (_, digit) => `COM${digit}`),
	...Array.from({ length: 10 }, (_, digit) => `LPT${digit}`)
])
