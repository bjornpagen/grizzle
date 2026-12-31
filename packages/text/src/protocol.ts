/**
 * The engine's protocol, the one statement of it: the contract between the `grizzle` command line (packages/cli) and
 * `grizzle-compile` (compiler/src/Main.idr), formats `grizzle.engine.request` and `grizzle.engine.answer`, version 2.
 *
 * The engine is a pure function from requests to answers. It takes no argument, reads one request per line on its
 * standard input and writes exactly one answer line per request on its standard output, in order, flushed, and exits
 * 0 at the end of its input; any other exit, or output that is not one answer line per request, is an engine fault. A
 * line is one canonical JSON text and one `\n`: UTF-8, members in code point order, no whitespace, every member
 * present, no null, integers only (safe, written canonically), NFC strings and keys. The engine opens no file, reads no
 * environment variable (the command line starts it with none) and writes nothing else: the command line does every read
 * and every write, and holds a whole answer to the files it may name before it writes any. One run and an editor's
 * resident loop are the same exchange: a run sends one line and closes the input.
 *
 * This module writes request lines and reads answer lines, each answer read strictly: its text must be the canonical
 * text of what was parsed, then every member is narrowed to the types below. Anything else is the engine's fault, never
 * the author's.
 */

import { framed } from "#text/framing.ts"
import { countedFamilies, type V1Family } from "#text/h14.ts"
import { compareCodePoints, isArray, isObject, readJson, writeJson } from "#text/json.ts"
import { sha256 } from "#text/sha256.ts"
import { jsonText, jsonValue } from "#text/utf8.ts"

/** The installation contract id, over the ordered login names and their decoded member digests. */
export const contractId = (
	members: ReadonlyArray<Readonly<{ login: string; member: Uint8Array }>>
): string => {
	const encoder = new TextEncoder()
	return sha256(framed(members.flatMap((m) => [encoder.encode(m.login), m.member]))).toHex()
}

/** One installation's canonical inputs entering a bundle's build digest (`Grizzle.Compile.Pipeline.bundleDigest`). */
export interface BundleDigestEntry {
	readonly root: string
	readonly planAdvice: PlanAdvice
	readonly installer: Installer
	readonly descriptionText: string
	readonly emitText: string
	readonly historyText: string
}

/** One external catalog's canonical root and text entering `bundleDigestWithExternal`. */
export interface ExternalDigestEntry {
	readonly root: string
	readonly text: string
}

/**
 * Framed SHA-256 over the compiler's source identity (`engineIdentity`), the project's installations (ascending by
 * root), and (when non-empty) a `"externalCatalogs"` frame followed by each external catalog's root and canonical text
 * SHA-256, matching `Grizzle.Compile.Pipeline.bundleDigestForExternal`.
 */
export const bundleDigestWithExternal = (
	engineIdentity: string,
	entries: ReadonlyArray<BundleDigestEntry>,
	externalCatalogs: ReadonlyArray<ExternalDigestEntry>
): string => {
	const encoder = new TextEncoder()
	const extFrames =
		externalCatalogs.length === 0
			? []
			: [
					encoder.encode("externalCatalogs"),
					...externalCatalogs.flatMap((x) => [
						encoder.encode(x.root),
						sha256(encoder.encode(x.text))
					])
				]
	return sha256(
		framed([
			encoder.encode(engineIdentity),
			...entries.flatMap((e) => [
				encoder.encode(e.root),
				encoder.encode(e.planAdvice),
				encoder.encode(e.installer),
				encoder.encode(e.descriptionText),
				encoder.encode(e.emitText),
				encoder.encode(e.historyText)
			]),
			...extFrames
		])
	).toHex()
}

/**
 * Framed SHA-256 over the compiler's source identity (`engineIdentity`) followed by the project's installations
 * (ascending by root), matching `Grizzle.Compile.Pipeline.bundleDigest`: binds every compiler-written
 * `reports/<root>/build.json` to every input the `generate` request carries and the compiler itself.
 */
export const bundleDigest = (
	engineIdentity: string,
	entries: ReadonlyArray<BundleDigestEntry>
): string => bundleDigestWithExternal(engineIdentity, entries, [])

/** The version both line formats carry; a reader reads exactly its own. */
export const protocolVersion = 2

/** A non-empty sequence. */
export type NonEmpty<A> = readonly [A, ...Array<A>]

/**
 * An installation's committed history as canonical snapshot texts: no folders is fresh, the first folder alone is
 * installed (generation zero), and every later folder follows its immediate predecessor, carrying any earlier ancestor
 * snapshots whose contracts remain accepted in the head's open window (`followingWithAncestors`, bounded by the open
 * window size) so the engine holds each surviving contract's recorded lock plan without adding bytes to `snapshot.json`.
 * A folder without a snapshot or out of sequence is refused by the command line before any request.
 */
export type HistoryText =
	| { readonly kind: "fresh" }
	| { readonly kind: "installed"; readonly snapshot: string }
	| { readonly kind: "following"; readonly previous: string; readonly snapshot: string }
	| {
			readonly kind: "followingWithAncestors"
			readonly ancestors: NonEmpty<string>
			readonly previous: string
			readonly snapshot: string
	  }

/**
 * What the author declares that no schema can state, for migrateNew and plan, request-wide: whether to contract an
 * open compatibility window (`--contract`), renames (`--rename <from>=<to>`), drops (`--drop <name>`) and values for
 * an attribute added to a relation that holds tuples (`--fill <column>=<literal>`). Names are the schema's own
 * identifiers joined by `.`, `<schema>.<relation>` or `<schema>.<relation>.<attribute>`; a rename keeps its class; a
 * fill's value is a Desc Value's canonical text. Each is a set in canonical order; an entry no change uses is refused
 * at its path.
 */
export interface Authorization {
	readonly contract: boolean
	readonly renames: ReadonlyArray<{ readonly from: string; readonly to: string }>
	readonly drops: ReadonlyArray<string>
	readonly fills: ReadonlyArray<{ readonly column: string; readonly value: string }>
	readonly reshapes: ReadonlyArray<string>
}

/**
 * A request, one of three kinds, every installation of the project in one request, ascending by root, each once:
 * - generate: every installation (Installed): its compile input (its canonical text; packages/schema's CompileInput,
 *   carrying the imported installations' interface record verbatim, each in `interfaces`), its history, whose committed
 *   snapshot holds the codebook every generated codec prints, the project's installer and its plan-advice switch. Answered by
 *   `generated`.
 * - migrateNew: each installation and the folder its draft is written as, `<n>_<name>` (n one more than the highest
 *   committed ordinal, 1 on a fresh history), with the authorization. Answered by `migrations`.
 * - plan: each installation, with the authorization: the decision a migrateNew of the same installations and
 *   authorization drafts under, without its folders: how each installation's next generation stands to its committed
 *   one (Verdict). Answered by `plans`, or refused with exactly the refusals that migrateNew answers.
 * - cross: one installed installation (its root, its committed snapshot's canonical text) with the v1 source it carries
 *   (CrossSource). Answered by `migrations`, one folder, which the command line writes as `<n>_crossing`.
 * Any kind may instead be answered `refused`, `unreadable` or `ice`.
 */
export type Request =
	| { readonly kind: "generate"; readonly installations: NonEmpty<Installed> }
	| {
			readonly kind: "migrateNew"
			readonly installations: NonEmpty<{
				readonly installed: Installed
				readonly folder: string
				readonly retirePredecessor: RetireDeclaration
				readonly steps: ReadonlyArray<DataStep>
			}>
			readonly authorization: Authorization
	  }
	| {
			readonly kind: "plan"
			readonly installations: NonEmpty<{
				readonly installed: Installed
				readonly retirePredecessor: RetireDeclaration
				readonly steps: ReadonlyArray<DataStep>
			}>
			readonly authorization: Authorization
	  }
	| {
			readonly kind: "cross"
			readonly root: string
			readonly snapshot: string
			readonly source: CrossSource
	  }

/**
 * A data step of a `migrateNew` or `plan` installation (its `steps`, in the author's order): a call of the write program named
 * `program` as the principal `principal`, under its claims' canonical JSON (`claims`, as the role's writer prints
 * them), on `args`, each parameter in its type's text input form, in the program's parameter order (the call's encoder
 * answers them: a string as itself, bytes as `\x` and their hex). The engine prints it as one call in the folder's
 * transaction; it refuses a program the principal does not call (GZ1019), arguments not the program's in number
 * (GZ1020) and a step whose every argument is an empty array (GZ1021).
 */
export interface DataStep {
	readonly program: string
	readonly principal: string
	readonly claims: string
	readonly args: ReadonlyArray<string>
}

/**
 * An installation's declared retirement of its committed generation (`retirePredecessor`, stated on every `migrateNew` and
 * `plan` installation, never on `generate`): none, or the committed generation it retires by ordinal, which an advance
 * whose write functions cannot serve beside the committed ones needs (the folder snapshot's window is then alone, why
 * `breaking`, retiring that generation).
 */
export type RetireDeclaration =
	| { readonly kind: "none" }
	| { readonly kind: "predecessor"; readonly ordinal: number }

/**
 * The project's plan-advice switch (its configuration's `planAdvice`, stated, never defaulted): whether the server's
 * pg_plan_advice holds every generated statement's plan (`on`), or not (`off`).
 */
export type PlanAdvice = "off" | "on"

/** One installation as every request carries it: its compile input's text, its history, the installer and the plan-advice switch. */
export interface Installed {
	readonly input: string
	readonly history: HistoryText
	readonly planAdvice: PlanAdvice
	readonly installer: Installer
}

/**
 * Who installs the project's databases (its configuration's `installer`, stated, never defaulted): a bootstrap
 * superuser, as on a local or self-hosted PostgreSQL 19, or a managed service's administrator, which cannot revoke
 * large-object writes from PUBLIC (PostgreSQL 19 accepts the REVOKE and changes nothing).
 */
export type Installer = "bootstrapSuperuser" | "managedAdministrator"

/** A schema module's generated pair, one member so half a pair cannot be answered: `<m>.g.js` and `<m>.g.d.ts`. */
export interface ModuleOutput {
	readonly module: string
	readonly js: string
	readonly dts: string
}

export const documentKinds = ["mcp", "openapi"] as const
export type DocumentKind = (typeof documentKinds)[number]

/** One browser-safe HTTP client module of an installation's login role, the file `clients/<root>/<login>.client.g.ts`. */
export interface Client {
	readonly root: string
	readonly login: string
	readonly text: string
}

/** One document of an installation's login role, the file `<kind>/<root>/<name>.json`. */
export interface Document {
	readonly kind: DocumentKind
	readonly root: string
	readonly name: string
	readonly text: string
}

/** An installation's deploy verbs' statements, the file `admin/<root>.ts`, which `grizzle migrate` imports. */
export interface Admin {
	readonly root: string
	readonly text: string
}

/**
 * An installation's publications, the file `publications/<root>.json`: each publication it serves with its relation and
 * the digest of its definition (Check.Installation publicationDefinition, the one GZ1110 compares), which an importing
 * installation pins. Answered only for an installation that publishes.
 */
export interface Publications {
	readonly root: string
	readonly text: string
}

/** One report of an installation (plans, locks, indexes, policy review), the file `reports/<root>/<name>`. */
export interface Report {
	readonly root: string
	readonly name: string
	readonly text: string
}

/**
 * Where a refusal is: a node of an installation's description (its preorder index: the index of its `{` among every
 * object's in the description's canonical text), which the command line locates through the input's SpanTable at the
 * TypeScript line that built it; a node of an installation's history snapshot, by its JSON path; or an entry of the
 * request's authorization, by its JSON path (`$.renames[0]`), which belongs to the whole request.
 */
export type At =
	| { readonly kind: "node"; readonly root: string; readonly node: number }
	| { readonly kind: "snapshot"; readonly root: string; readonly path: string }
	| { readonly kind: "authorization"; readonly path: string }
	| { readonly kind: "source"; readonly path: string }

/** One of the author's mistakes: its code (`GZ` and four digits, never GZ0001 or GZ0002, which are unreadable's), where it is, and its message. */
export interface EngineRefusal {
	readonly code: string
	readonly at: At
	readonly message: string
}

/**
 * An installation's interface record after a folder: the `grizzle.interface` record (the canonical value of
 * `migrations/<root>/<folder>/interface.json`, packages/schema's codec), or none when it exports nothing.
 * The engine is its one author: the command line writes it, never computes it.
 */
export type Published =
	| { readonly kind: "exports"; readonly record: string }
	| { readonly kind: "none" }

/**
 * One installation's draft: unchanged, or a new folder: its files (each one path segment, written as
 * `migrations/<root>/<folder>/<path>`, ascending by path, each once), the snapshot after it (written as
 * `migrations/<root>/<folder>/snapshot.json`) and its interface record. On the wire the snapshot and the record are JSON objects
 * embedded in the answer; the reader gives each as its canonical text. An existing folder is never rewritten.
 */
export type Change =
	| { readonly kind: "unchanged" }
	| {
			readonly kind: "folder"
			readonly files: ReadonlyArray<{ readonly path: string; readonly text: string }>
			readonly snapshot: string
			readonly interface: Published
	  }

/**
 * Why two generations' write functions cannot serve together: a counterflow link on `relation` lies on a dangerous
 * cycle, so together they are not robust under READ COMMITTED (`notRobust`), or they take row locks of `relations` in
 * a cycle, so they can deadlock (`rowCycle`). `message` is the engine's sentence for it, the one GZ1016 says.
 */
export type BesideConflict =
	| { readonly kind: "notRobust"; readonly relation: string; readonly message: string }
	| { readonly kind: "rowCycle"; readonly relations: NonEmpty<string>; readonly message: string }
	| {
			readonly kind: "schemaMoved"
			readonly from: string
			readonly to: string
			readonly message: string
	  }
	| {
			readonly kind: "columnRenamed"
			readonly relation: string
			readonly from: string
			readonly to: string
			readonly message: string
	  }

/**
 * One installation's verdict: how the generation its drafts advance to stands to its committed one, decided by the
 * engine's one placement of a draft (Migrate.Draft's `place`), which `migrateNew` drafts under:
 * - first: nothing is committed, so it is the installation's first generation;
 * - beside: its write functions serve beside those of the committed generation (`committed`, its ordinal), so bindings
 *   of both may run together and no retirement is declared;
 * - retiring: they cannot (each conflict), and the committed generation retires with the folder, as the installation's
 *   `retirePredecessor` declares: its bindings drain before the folder serves.
 * A generation that cannot serve beside its committed one where no retirement is declared, and a declaration the draft
 * has no use for, are no verdict: they are refused as `migrateNew` refuses them (GZ1016, GZ1017, GZ1018), each naming
 * the retirements entry the configuration needs.
 */
export type Verdict =
	| { readonly kind: "first" }
	| { readonly kind: "beside"; readonly committed: number }
	| {
			readonly kind: "retiring"
			readonly committed: number
			readonly conflicts: NonEmpty<BesideConflict>
	  }

/**
 * An answer:
 * - generated: every output of a generate run, each list ascending and each member once (modules by module, documents
 *   by kind, root and name, admin and publications by root, reports by root and name); every path is built from a root the request
 *   holds, so two installations cannot answer one file;
 * - migrations, plans: one member per installation of the request, in its order;
 * - refused: the author's mistakes; nothing is written;
 * - unreadable: the request was not one canonical request of this version (GZ0001 malformed, GZ0002 another format or
 *   version), at the JSON path of its first offending node: the command line's bug, never the author's;
 * - ice: an internal compiler error, the engine's bug.
 */
export type Answer =
	| {
			readonly kind: "generated"
			readonly modules: ReadonlyArray<ModuleOutput>
			readonly clients: ReadonlyArray<Client>
			readonly documents: ReadonlyArray<Document>
			readonly admin: ReadonlyArray<Admin>
			readonly publications: ReadonlyArray<Publications>
			readonly reports: ReadonlyArray<Report>
	  }
	| {
			readonly kind: "migrations"
			readonly migrations: NonEmpty<{ readonly root: string; readonly change: Change }>
	  }
	| {
			readonly kind: "plans"
			readonly plans: NonEmpty<{ readonly root: string; readonly verdict: Verdict }>
	  }
	| { readonly kind: "refused"; readonly refusals: NonEmpty<EngineRefusal> }
	| {
			readonly kind: "unreadable"
			readonly code: "GZ0001" | "GZ0002"
			readonly path: string
			readonly message: string
	  }
	| { readonly kind: "ice"; readonly message: string }

export type Read<A> =
	| { readonly kind: "read"; readonly value: A }
	| { readonly kind: "malformed"; readonly detail: string }

const read = <A>(value: A): Read<A> => ({ kind: "read", value })

const malformed = <A>(detail: string): Read<A> => ({ kind: "malformed", detail })

/** The JSON text of a string: the one quoting of a text in the protocol and in messages. */
export const jsonString = (text: string): string =>
	text.isWellFormed() ? jsonText(text) : writeJson(text)

/** Code point order of two texts, which is the order of their UTF-8 bytes. */
export const compareText = (a: string, b: string): -1 | 0 | 1 => {
	const c = compareCodePoints(a, b)
	return c < 0 ? -1 : c > 0 ? 1 : 0
}

const compareKeys = (a: ReadonlyArray<string>, b: ReadonlyArray<string>): number => {
	for (let i = 0; i < a.length && i < b.length; i++) {
		const c = compareText(a[i] ?? "", b[i] ?? "")
		if (c !== 0) {
			return c
		}
	}
	return a.length - b.length
}

type JsonRecord = Readonly<Record<string, unknown>>

const isRecord = (v: unknown): v is JsonRecord =>
	typeof v === "object" && v !== null && !Array.isArray(v)

/**
 * The decimal width of IEEE 754 binary64 Number.MAX_SAFE_INTEGER (2^53 - 1 = 9007199254740991).
 *
 * @formatConstant IEEE 754 binary64 safe integer decimal digit count
 */
const maxSafeIntegerDigits = 16

/**
 * The first fifteen decimal digits of Number.MAX_SAFE_INTEGER (9007199254740991).
 *
 * @formatConstant IEEE 754 binary64 safe integer leading fifteen digits
 */
const maxSafeIntegerPrefix = 900_719_925_474_099

/**
 * The sixteenth decimal digit of Number.MAX_SAFE_INTEGER (9007199254740991).
 *
 * @formatConstant IEEE 754 binary64 safe integer trailing digit
 */
const maxSafeIntegerLastDigit = 1

/** Reusable scratch slot holding the last object key scanned by `scanKey`, avoiding per-key allocations. */
interface KeySlot {
	start: number
	end: number
	simple: boolean
	decoded: string
}

/** Whether `text[aStart..aEnd)` is strictly less than `text[bStart..bEnd)` in code unit order (exact code point order for escape-free, surrogate-free strings). */
const isSliceLess = (
	text: string,
	aStart: number,
	aEnd: number,
	bStart: number,
	bEnd: number
): boolean => {
	const aLen = aEnd - aStart
	const bLen = bEnd - bStart
	const minLen = aLen < bLen ? aLen : bLen
	for (let i = 0; i < minLen; i += 1) {
		const ca = text.charCodeAt(aStart + i)
		const cb = text.charCodeAt(bStart + i)
		if (ca !== cb) {
			return ca < cb
		}
	}
	return aLen < bLen
}

/** Unescapes a string slice whose escapes were already validated as canonical JSON escapes. */
const unescapeCanonical = (text: string, start: number, end: number): string => {
	let out = ""
	let chunkStart = start
	let i = start
	while (i < end) {
		if (text.charCodeAt(i) === 0x5c) {
			if (i > chunkStart) {
				out += text.slice(chunkStart, i)
			}
			const e = text.charCodeAt(i + 1)
			if (e === 0x22) {
				out += '"'
				i += 2
			} else if (e === 0x5c) {
				out += "\\"
				i += 2
			} else if (e === 0x62) {
				out += "\b"
				i += 2
			} else if (e === 0x66) {
				out += "\f"
				i += 2
			} else if (e === 0x6e) {
				out += "\n"
				i += 2
			} else if (e === 0x72) {
				out += "\r"
				i += 2
			} else if (e === 0x74) {
				out += "\t"
				i += 2
			} else {
				const hi = text.charCodeAt(i + 4) - 0x30
				const loChar = text.charCodeAt(i + 5)
				const lo = loChar <= 0x39 ? loChar - 0x30 : loChar - 0x61 + 10
				out += String.fromCharCode((hi << 4) | lo)
				i += 6
			}
			chunkStart = i
		} else {
			i += 1
		}
	}
	if (chunkStart < end) {
		out += text.slice(chunkStart, end)
	}
	return out
}

/**
 * Validates one canonical escape starting at `text[at] === '\\'` and returns the index after it, or `-4` when
 * invalid or non-canonical (`canonicalJson` emits only `\"`, `\\`, `\b`, `\f`, `\n`, `\r`, `\t`, and lowercase
 * `\u00xx` for the remaining control characters below U+0020).
 */
const skipCanonicalEscape = (text: string, at: number, len: number): number => {
	const next = text.charCodeAt(at + 1)
	if (
		next === 0x22 ||
		next === 0x5c ||
		next === 0x62 ||
		next === 0x66 ||
		next === 0x6e ||
		next === 0x72 ||
		next === 0x74
	) {
		return at + 2
	}
	if (next === 0x75 && at + 5 < len) {
		const h0 = text.charCodeAt(at + 2)
		const h1 = text.charCodeAt(at + 3)
		if (h0 !== 0x30 || h1 !== 0x30) {
			return -4
		}
		const h2 = text.charCodeAt(at + 4)
		const h3 = text.charCodeAt(at + 5)
		if (h2 === 0x30) {
			return (h3 >= 0x30 && h3 <= 0x37) || h3 === 0x62 || h3 === 0x65 || h3 === 0x66 ? at + 6 : -4
		}
		if (h2 === 0x31) {
			return (h3 >= 0x30 && h3 <= 0x39) || (h3 >= 0x61 && h3 <= 0x66) ? at + 6 : -4
		}
	}
	return -4
}

/** Diagnostic message for a negative error code returned by `scanStringValue` or `scanKey`. */
const stringFault = (code: number): string => {
	switch (code) {
		case -1:
			return "not JSON: a string is not closed"
		case -2:
			return "not JSON: a string holds a control character"
		case -3:
			return "not JSON: a string holds a lone surrogate"
		case -5:
			return "a string is no NFC string"
		default:
			return "not canonical JSON"
	}
}

/**
 * Validates one canonical NFC JSON string value starting at `openQuote`, returning the index past its closing `"` or a
 * negative fault code. Pure ASCII strings are guaranteed well-formed and NFC without allocating a substring.
 */
const scanStringValue = (text: string, openQuote: number, len: number): number => {
	let at = openQuote + 1
	const start = at
	let hasEscape = false
	let hasNonAscii = false
	while (at < len) {
		const c = text.charCodeAt(at)
		if (c >= 0x20 && c < 0x80 && c !== 0x22 && c !== 0x5c) {
			at += 1
			continue
		}
		if (c === 0x22) {
			if (hasNonAscii) {
				const decoded = hasEscape ? unescapeCanonical(text, start, at) : text.slice(start, at)
				if (decoded.normalize("NFC") !== decoded) {
					return -5
				}
			}
			return at + 1
		}
		if (c === 0x5c) {
			hasEscape = true
			const nextAt = skipCanonicalEscape(text, at, len)
			if (nextAt < 0) {
				return nextAt
			}
			at = nextAt
			continue
		}
		if (c < 0x20) {
			return -2
		}
		hasNonAscii = true
		if (c >= 0xd800 && c <= 0xdfff) {
			if (c <= 0xdbff) {
				const low = text.charCodeAt(at + 1)
				if (low >= 0xdc00 && low <= 0xdfff) {
					at += 2
					continue
				}
			}
			return -3
		}
		at += 1
	}
	return -1
}

/**
 * Validates one canonical NFC JSON object key starting at `openQuote`, records its raw span (and decoded text when
 * escaped or holding a surrogate) into `out`, and returns the index past its closing `"` or a negative fault code.
 */
const scanKey = (text: string, openQuote: number, len: number, out: KeySlot): number => {
	let at = openQuote + 1
	const start = at
	let hasEscape = false
	let hasNonAscii = false
	let hasSurrogate = false
	while (at < len) {
		const c = text.charCodeAt(at)
		if (c >= 0x20 && c < 0x80 && c !== 0x22 && c !== 0x5c) {
			at += 1
			continue
		}
		if (c === 0x22) {
			const end = at
			let decoded = ""
			if (hasNonAscii) {
				decoded = hasEscape ? unescapeCanonical(text, start, end) : text.slice(start, end)
				if (decoded.normalize("NFC") !== decoded) {
					return -5
				}
			} else if (hasEscape) {
				decoded = unescapeCanonical(text, start, end)
			}
			out.start = start
			out.end = end
			out.simple = !hasEscape && !hasSurrogate
			out.decoded = out.simple ? "" : decoded
			return end + 1
		}
		if (c === 0x5c) {
			hasEscape = true
			const nextAt = skipCanonicalEscape(text, at, len)
			if (nextAt < 0) {
				return nextAt
			}
			at = nextAt
			continue
		}
		if (c < 0x20) {
			return -2
		}
		hasNonAscii = true
		if (c >= 0xd800 && c <= 0xdfff) {
			if (c <= 0xdbff) {
				const low = text.charCodeAt(at + 1)
				if (low >= 0xdc00 && low <= 0xdfff) {
					hasSurrogate = true
					at += 2
					continue
				}
			}
			return -3
		}
		at += 1
	}
	return -1
}

/**
 * Verifies in one iterative zero-AST pass that `text` is one canonical protocol JSON value: zero whitespace outside
 * strings, no `null`, canonical safe integers, canonical string escapes, no lone surrogates, NFC strings and keys, and
 * object keys in strictly ascending Unicode code point order (which rejects duplicates too). Returns a fault message
 * or `undefined` when valid.
 */
const verifyCanonical = (text: string): string | undefined => {
	const len = text.length
	let at = 0
	const kinds: Array<number> = []
	const prevSimple: Array<boolean> = []
	const prevStart: Array<number> = []
	const prevEnd: Array<number> = []
	const prevKey: Array<string> = []
	const key: KeySlot = { start: 0, end: 0, simple: true, decoded: "" }
	let depth = 0
	let expectValue = true
	for (;;) {
		if (expectValue) {
			if (at >= len) {
				return `not JSON: no JSON value starts at ${at}`
			}
			const c = text.charCodeAt(at)
			if (c === 0x22) {
				const nextAt = scanStringValue(text, at, len)
				if (nextAt < 0) {
					return stringFault(nextAt)
				}
				at = nextAt
				expectValue = false
				if (depth === 0) {
					break
				}
			} else if (c === 0x7b) {
				at += 1
				if (at < len && text.charCodeAt(at) === 0x7d) {
					at += 1
					expectValue = false
					if (depth === 0) {
						break
					}
				} else {
					if (at >= len || text.charCodeAt(at) !== 0x22) {
						return "not canonical JSON"
					}
					const nextAt = scanKey(text, at, len, key)
					if (nextAt < 0) {
						return stringFault(nextAt)
					}
					at = nextAt
					if (at >= len || text.charCodeAt(at) !== 0x3a) {
						return "not canonical JSON"
					}
					at += 1
					kinds[depth] = 1
					prevSimple[depth] = key.simple
					prevStart[depth] = key.start
					prevEnd[depth] = key.end
					prevKey[depth] = key.decoded
					depth += 1
				}
			} else if (c === 0x5b) {
				at += 1
				if (at < len && text.charCodeAt(at) === 0x5d) {
					at += 1
					expectValue = false
					if (depth === 0) {
						break
					}
				} else {
					kinds[depth] = 0
					depth += 1
				}
			} else if (c === 0x74) {
				if (
					text.charCodeAt(at + 1) === 0x72 &&
					text.charCodeAt(at + 2) === 0x75 &&
					text.charCodeAt(at + 3) === 0x65
				) {
					at += 4
					expectValue = false
					if (depth === 0) {
						break
					}
				} else {
					return `not JSON: no JSON value starts at ${at}`
				}
			} else if (c === 0x66) {
				if (
					text.charCodeAt(at + 1) === 0x61 &&
					text.charCodeAt(at + 2) === 0x6c &&
					text.charCodeAt(at + 3) === 0x73 &&
					text.charCodeAt(at + 4) === 0x65
				) {
					at += 5
					expectValue = false
					if (depth === 0) {
						break
					}
				} else {
					return `not JSON: no JSON value starts at ${at}`
				}
			} else if (c === 0x30) {
				at += 1
				expectValue = false
				if (depth === 0) {
					break
				}
			} else if (c === 0x2d || (c >= 0x31 && c <= 0x39)) {
				const digitStart = c === 0x2d ? at + 1 : at
				if (c === 0x2d) {
					at += 1
					const first = text.charCodeAt(at)
					if (!(first >= 0x31 && first <= 0x39)) {
						return "not canonical JSON"
					}
				}
				at += 1
				while (at < len) {
					const d = text.charCodeAt(at)
					if (d < 0x30 || d > 0x39) {
						break
					}
					at += 1
				}
				const digits = at - digitStart
				if (digits >= maxSafeIntegerDigits) {
					if (digits > maxSafeIntegerDigits) {
						return "a number is no safe integer"
					}
					let hi15 = 0
					for (let i = 0; i < maxSafeIntegerDigits - 1; i += 1) {
						hi15 = hi15 * 10 + (text.charCodeAt(digitStart + i) - 0x30)
					}
					const last = text.charCodeAt(digitStart + maxSafeIntegerDigits - 1) - 0x30
					if (
						hi15 > maxSafeIntegerPrefix ||
						(hi15 === maxSafeIntegerPrefix && last > maxSafeIntegerLastDigit)
					) {
						return "a number is no safe integer"
					}
				}
				expectValue = false
				if (depth === 0) {
					break
				}
			} else if (c === 0x6e) {
				return "null is not admitted in canonical JSON"
			} else {
				return "not canonical JSON"
			}
		} else {
			if (at >= len) {
				return `not JSON: unclosed container at ${at}`
			}
			const c = text.charCodeAt(at)
			const top = depth - 1
			const isObj = kinds[top] === 1
			if (c === 0x2c) {
				at += 1
				if (isObj) {
					if (at >= len || text.charCodeAt(at) !== 0x22) {
						return "not canonical JSON"
					}
					const nextAt = scanKey(text, at, len, key)
					if (nextAt < 0) {
						return stringFault(nextAt)
					}
					at = nextAt
					const pSimple = prevSimple[top] === true
					const pStart = prevStart[top] ?? 0
					const pEnd = prevEnd[top] ?? 0
					if (pSimple && key.simple) {
						if (!isSliceLess(text, pStart, pEnd, key.start, key.end)) {
							return "not canonical JSON"
						}
					} else {
						const prevStr = pSimple ? text.slice(pStart, pEnd) : (prevKey[top] ?? "")
						const curStr = key.simple ? text.slice(key.start, key.end) : key.decoded
						if (compareCodePoints(prevStr, curStr) >= 0) {
							return "not canonical JSON"
						}
					}
					if (at >= len || text.charCodeAt(at) !== 0x3a) {
						return "not canonical JSON"
					}
					at += 1
					prevSimple[top] = key.simple
					prevStart[top] = key.start
					prevEnd[top] = key.end
					prevKey[top] = key.decoded
				}
				expectValue = true
			} else if (c === (isObj ? 0x7d : 0x5d)) {
				at += 1
				depth -= 1
				if (depth === 0) {
					break
				}
			} else {
				return "not canonical JSON"
			}
		}
	}
	return at === len ? undefined : "not canonical JSON"
}

/**
 * Reads `text` as one canonical JSON text (members in code point order, no whitespace, no null, safe integers, NFC
 * strings), to its plain value.
 */
export const readCanonical = (text: string): Read<unknown> => {
	const fault = verifyCanonical(text)
	if (fault !== undefined) {
		return malformed(fault)
	}
	return read(jsonValue(text))
}

/** Advances `at` past one already-validated canonical JSON string starting at `text[at] === '"'`. */
const skipValidatedString = (text: string, at: number, len: number): number => {
	let i = at + 1
	while (i < len) {
		const c = text.charCodeAt(i)
		if (c === 0x22) {
			return i + 1
		}
		if (c === 0x5c) {
			i += 2
			continue
		}
		i += 1
	}
	return len
}

/** Advances `at` past one already-validated canonical JSON value without allocating AST nodes. */
const skipValidatedValue = (text: string, at: number, len: number): number => {
	const first = text.charCodeAt(at)
	if (first === 0x22) {
		return skipValidatedString(text, at, len)
	}
	if (first === 0x74) {
		return at + 4
	}
	if (first === 0x66) {
		return at + 5
	}
	if (first === 0x7b || first === 0x5b) {
		let depth = 1
		let i = at + 1
		while (i < len && depth > 0) {
			const c = text.charCodeAt(i)
			if (c === 0x22) {
				i = skipValidatedString(text, i, len)
				continue
			}
			if (c === 0x7b || c === 0x5b) {
				depth += 1
			} else if (c === 0x7d || c === 0x5d) {
				depth -= 1
			}
			i += 1
		}
		return i
	}
	let i = at + 1
	while (i < len) {
		const c = text.charCodeAt(i)
		if (c < 0x30 || c > 0x39) {
			break
		}
		i += 1
	}
	return i
}

/**
 * Verifies the whole `text` as canonical JSON in one zero-AST pass (`verifyCanonical`), requires a top-level JSON
 * object, and returns the raw canonical JSON slice of ONLY the named top-level fields in `wanted`.
 */
export const readCanonicalFieldTexts = (
	text: string,
	wanted: ReadonlyArray<string>
): Read<ReadonlyMap<string, string>> => {
	const canonicalFault = verifyCanonical(text)
	if (canonicalFault !== undefined) {
		return malformed(canonicalFault)
	}
	const len = text.length
	if (len === 0 || text.charCodeAt(0) !== 0x7b) {
		return malformed("expected a JSON object")
	}
	const out = new Map<string, string>()
	if (len === 2 && text.charCodeAt(1) === 0x7d) {
		return read(out)
	}
	const wantSet = new Set(wanted)
	let at = 1
	while (at < len) {
		const keyStart = at + 1
		const afterKey = skipValidatedString(text, at, len)
		const keyEnd = afterKey - 1
		const rawKey = text.slice(keyStart, keyEnd)
		const keyText = rawKey.includes("\\") ? unescapeCanonical(text, keyStart, keyEnd) : rawKey
		const valStart = afterKey + 1
		const valEnd = skipValidatedValue(text, valStart, len)
		if (wantSet.has(keyText)) {
			out.set(keyText, text.slice(valStart, valEnd))
		}
		at = valEnd
		if (at >= len || text.charCodeAt(at) === 0x7d) {
			break
		}
		at += 1
	}
	return read(out)
}

/**
 * Verifies the whole `text` as canonical JSON in one zero-AST pass (`verifyCanonical`), requires a top-level JSON
 * object, and parses ONLY the named top-level fields in `wanted` (skipping large sibling fields such as `objects`
 * without allocating their AST).
 */
export const readCanonicalFields = (
	text: string,
	wanted: ReadonlyArray<string>
): Read<ReadonlyMap<string, unknown>> => {
	const raw = readCanonicalFieldTexts(text, wanted)
	if (raw.kind === "malformed") {
		return raw
	}
	const out = new Map<string, unknown>()
	for (const [k, slice] of raw.value) {
		out.set(k, jsonValue(slice))
	}
	return read(out)
}

const exactly = (v: unknown, members: ReadonlyArray<string>, what: string): Read<JsonRecord> => {
	if (!isRecord(v)) {
		return malformed(`${what} is no object`)
	}
	const keys = Object.keys(v).toSorted(compareText)
	const expected = members.toSorted(compareText)
	return keys.length === expected.length && keys.every((k, i) => k === expected[i])
		? read(v)
		: malformed(`${what} is not exactly {${members.join(", ")}}`)
}

/** One path segment: a name, not `.` or `..`, with no separator and no control character. */
const isSegment = (v: unknown): v is string => {
	if (typeof v !== "string" || v === "" || v === "." || v === "..") {
		return false
	}
	for (let i = 0; i < v.length; i++) {
		const c = v.charCodeAt(i)
		if (c < 0x20 || c === 0x2f || c === 0x5c) {
			return false
		}
	}
	return true
}

const isCount = (v: unknown): v is number =>
	typeof v === "number" && Number.isSafeInteger(v) && v >= 0

const isDigit = (code: number): boolean => code >= 0x30 && code <= 0x39

const isCode = (v: unknown): v is string =>
	typeof v === "string" &&
	v.length === 6 &&
	v.startsWith("GZ") &&
	isDigit(v.charCodeAt(2)) &&
	isDigit(v.charCodeAt(3)) &&
	isDigit(v.charCodeAt(4)) &&
	isDigit(v.charCodeAt(5))

/** Reads a JSON array element by element, each strictly after the one before by its key. */
const readSeq = <A>(
	v: unknown,
	what: string,
	readOne: (item: unknown) => Read<A>,
	key: (a: A) => ReadonlyArray<string>
): Read<ReadonlyArray<A>> => {
	if (!Array.isArray(v)) {
		return malformed(`${what} is no array`)
	}
	const items: ReadonlyArray<unknown> = v
	const out: Array<A> = []
	for (const item of items) {
		const one = readOne(item)
		if (one.kind === "malformed") {
			return one
		}
		const last = out.at(-1)
		if (last !== undefined && compareKeys(key(last), key(one.value)) >= 0) {
			return malformed(`${what} is not in ascending order, each once`)
		}
		out.push(one.value)
	}
	return read(out)
}

const readModule = (v: unknown): Read<ModuleOutput> => {
	const r = exactly(v, ["dts", "js", "module"], "a module output")
	if (r.kind === "malformed") {
		return r
	}
	const { dts, js, module } = r.value
	return typeof dts === "string" && typeof js === "string" && typeof module === "string"
		? read({ module, js, dts })
		: malformed("a module output's members are no strings")
}

const isDocumentKind = (v: unknown): v is DocumentKind => documentKinds.some((k) => k === v)

const readDocument = (v: unknown): Read<Document> => {
	const r = exactly(v, ["kind", "name", "root", "text"], "a document")
	if (r.kind === "malformed") {
		return r
	}
	const { kind, name, root, text } = r.value
	return isDocumentKind(kind) && isSegment(name) && isSegment(root) && typeof text === "string"
		? read({ kind, root, name, text })
		: malformed("a document's members are malformed")
}

/** The canonical text of a plain value read from a canonical text: its members in code point order, as it was read. */
export const textOf = (v: unknown): string => {
	if (typeof v === "string") {
		return jsonString(v)
	}
	if (typeof v === "number" || typeof v === "boolean") {
		return `${v}`
	}
	if (Array.isArray(v)) {
		const items: ReadonlyArray<unknown> = v
		return `[${items.map(textOf).join(",")}]`
	}
	if (isRecord(v)) {
		const keys = Object.keys(v).toSorted(compareText)
		return `{${keys.map((k) => `${jsonString(k)}:${textOf(v[k])}`).join(",")}}`
	}
	return "null"
}

const readAt = (v: unknown): Read<At> => {
	if (!isRecord(v)) {
		return malformed("a refusal's at is no object")
	}
	switch (v["kind"]) {
		case "node": {
			const r = exactly(v, ["kind", "node", "root"], "a node at")
			if (r.kind === "malformed") {
				return r
			}
			const { node, root } = r.value
			return isCount(node) && isSegment(root)
				? read({ kind: "node", root, node })
				: malformed("a node at's members are malformed")
		}
		case "snapshot": {
			const r = exactly(v, ["kind", "path", "root"], "a snapshot at")
			if (r.kind === "malformed") {
				return r
			}
			const { path, root } = r.value
			return typeof path === "string" && isSegment(root)
				? read({ kind: "snapshot", root, path })
				: malformed("a snapshot at's members are malformed")
		}
		case "authorization": {
			const r = exactly(v, ["kind", "path"], "an authorization at")
			if (r.kind === "malformed") {
				return r
			}
			const { path } = r.value
			return typeof path === "string"
				? read({ kind: "authorization", path })
				: malformed("an authorization at's path is no string")
		}
		case "source": {
			const r = exactly(v, ["kind", "path"], "a source at")
			if (r.kind === "malformed") {
				return r
			}
			const { path } = r.value
			return typeof path === "string"
				? read({ kind: "source", path })
				: malformed("a source at's path is no string")
		}
		default:
			return malformed("a refusal's at is no node, snapshot, authorization or source")
	}
}

const readRefusal = (v: unknown): Read<EngineRefusal> => {
	const r = exactly(v, ["at", "code", "message"], "a refusal")
	if (r.kind === "malformed") {
		return r
	}
	const { code, message } = r.value
	const at = readAt(r.value["at"])
	if (at.kind === "malformed") {
		return at
	}
	return isCode(code) && code !== "GZ0001" && code !== "GZ0002" && typeof message === "string"
		? read({ code, at: at.value, message })
		: malformed("a refusal's members are malformed")
}

/** An installation's one file of the answer, by its root: its admin module, or its publications. */
const readRootFile =
	(what: string) =>
	(v: unknown): Read<{ readonly root: string; readonly text: string }> => {
		const r = exactly(v, ["root", "text"], what)
		if (r.kind === "malformed") {
			return r
		}
		const { root, text } = r.value
		return isSegment(root) && typeof text === "string"
			? read({ root, text })
			: malformed(`${what}'s members are no strings`)
	}

const readReport = (v: unknown): Read<Report> => {
	const r = exactly(v, ["name", "root", "text"], "a report")
	if (r.kind === "malformed") {
		return r
	}
	const { name, root, text } = r.value
	return isSegment(name) && isSegment(root) && typeof text === "string"
		? read({ root, name, text })
		: malformed("a report's members are no strings")
}

const readClient = (v: unknown): Read<Client> => {
	const r = exactly(v, ["login", "root", "text"], "a client module")
	if (r.kind === "malformed") {
		return r
	}
	const { login, root, text } = r.value
	return isSegment(login) && isSegment(root) && typeof text === "string"
		? read({ root, login, text })
		: malformed("a client module's members are malformed")
}

const readGenerated = (v: JsonRecord): Read<Answer> => {
	const r = exactly(
		v,
		["admin", "clients", "documents", "kind", "modules", "publications", "reports"],
		"generated"
	)
	if (r.kind === "malformed") {
		return r
	}
	const modules = readSeq(r.value["modules"], "modules", readModule, (m) => [m.module])
	if (modules.kind === "malformed") {
		return modules
	}
	const clients = readSeq(r.value["clients"], "clients", readClient, (c) => [c.root, c.login])
	if (clients.kind === "malformed") {
		return clients
	}
	const documents = readSeq(r.value["documents"], "documents", readDocument, (d) => [
		d.kind,
		d.root,
		d.name
	])
	if (documents.kind === "malformed") {
		return documents
	}
	const admin = readSeq(r.value["admin"], "admin", readRootFile("an admin module"), (a) => [a.root])
	if (admin.kind === "malformed") {
		return admin
	}
	const publications = readSeq(
		r.value["publications"],
		"publications",
		readRootFile("an installation's publications"),
		(p) => [p.root]
	)
	if (publications.kind === "malformed") {
		return publications
	}
	const reports = readSeq(r.value["reports"], "reports", readReport, (p) => [p.root, p.name])
	if (reports.kind === "malformed") {
		return reports
	}
	return read({
		kind: "generated",
		modules: modules.value,
		clients: clients.value,
		documents: documents.value,
		admin: admin.value,
		publications: publications.value,
		reports: reports.value
	})
}

const readPublished = (v: unknown): Read<Published> => {
	if (!isRecord(v)) {
		return malformed("an interface is no object")
	}
	if (v["kind"] === "none") {
		const r = exactly(v, ["kind"], "a none interface")
		return r.kind === "malformed" ? r : read({ kind: "none" })
	}
	const r = exactly(v, ["kind", "record"], "an exports interface")
	if (r.kind === "malformed") {
		return r
	}
	return r.value["kind"] === "exports" && isRecord(r.value["record"])
		? read({ kind: "exports", record: textOf(r.value["record"]) })
		: malformed("an interface is neither exports nor none")
}

const readFolderFile = (v: unknown): Read<{ readonly path: string; readonly text: string }> => {
	const r = exactly(v, ["path", "text"], "a folder file")
	if (r.kind === "malformed") {
		return r
	}
	const { path, text } = r.value
	return isSegment(path) && typeof text === "string"
		? read({ path, text })
		: malformed("a folder file's members are no strings")
}

const readChange = (v: unknown): Read<Change> => {
	if (!isRecord(v)) {
		return malformed("a change is no object")
	}
	if (v["kind"] === "unchanged") {
		const r = exactly(v, ["kind"], "an unchanged change")
		return r.kind === "malformed" ? r : read({ kind: "unchanged" })
	}
	const r = exactly(v, ["files", "interface", "kind", "snapshot"], "a folder change")
	if (r.kind === "malformed") {
		return r
	}
	if (r.value["kind"] !== "folder" || !isRecord(r.value["snapshot"])) {
		return malformed("a change is neither unchanged nor a folder with its snapshot")
	}
	const files = readSeq(r.value["files"], "a folder's files", readFolderFile, (f) => [f.path])
	if (files.kind === "malformed") {
		return files
	}
	const published = readPublished(r.value["interface"])
	if (published.kind === "malformed") {
		return published
	}
	return read({
		kind: "folder",
		files: files.value,
		snapshot: textOf(r.value["snapshot"]),
		interface: published.value
	})
}

const readRooted = <A>(
	v: unknown,
	what: string,
	member: string,
	readOne: (item: unknown) => Read<A>
): Read<ReadonlyArray<{ readonly root: string; readonly value: A }>> =>
	readSeq(
		v,
		what,
		(item) => {
			const r = exactly(item, [member, "root"], `a member of ${what}`)
			if (r.kind === "malformed") {
				return r
			}
			const root = r.value["root"]
			const one = readOne(r.value[member])
			if (one.kind === "malformed") {
				return one
			}
			return isSegment(root)
				? read({ root, value: one.value })
				: malformed(`a root of ${what} is no string`)
		},
		(m) => [m.root]
	)

const readConflict = (v: unknown): Read<BesideConflict> => {
	if (!isRecord(v)) {
		return malformed("a conflict is no object")
	}
	if (v["kind"] === "notRobust") {
		const r = exactly(v, ["kind", "message", "relation"], "a notRobust conflict")
		if (r.kind === "malformed") {
			return r
		}
		const { message, relation } = r.value
		return typeof message === "string" && typeof relation === "string"
			? read({ kind: "notRobust", relation, message })
			: malformed("a notRobust conflict's members are no strings")
	}
	if (v["kind"] === "schemaMoved") {
		const r = exactly(v, ["from", "kind", "message", "to"], "a schemaMoved conflict")
		if (r.kind === "malformed") {
			return r
		}
		const { from, message, to } = r.value
		return typeof from === "string" && typeof to === "string" && typeof message === "string"
			? read({ kind: "schemaMoved", from, to, message })
			: malformed("a schemaMoved conflict's members are no strings")
	}
	if (v["kind"] === "columnRenamed") {
		const r = exactly(v, ["from", "kind", "message", "relation", "to"], "a columnRenamed conflict")
		if (r.kind === "malformed") {
			return r
		}
		const { from, message, relation, to } = r.value
		return typeof relation === "string" &&
			typeof from === "string" &&
			typeof to === "string" &&
			typeof message === "string"
			? read({ kind: "columnRenamed", relation, from, to, message })
			: malformed("a columnRenamed conflict's members are no strings")
	}
	const r = exactly(v, ["kind", "message", "relations"], "a rowCycle conflict")
	if (r.kind === "malformed") {
		return r
	}
	const { message, relations } = r.value
	if (r.value["kind"] !== "rowCycle" || typeof message !== "string" || !Array.isArray(relations)) {
		return malformed("a conflict is neither notRobust nor rowCycle")
	}
	const items: ReadonlyArray<unknown> = relations
	const names = items.filter((o): o is string => typeof o === "string")
	const [first, ...rest] = names
	return first === undefined || names.length !== items.length
		? malformed("a rowCycle conflict names no relation, or one that is no string")
		: read({ kind: "rowCycle", relations: [first, ...rest], message })
}

const readVerdict = (v: unknown): Read<Verdict> => {
	if (!isRecord(v)) {
		return malformed("a verdict is no object")
	}
	switch (v["kind"]) {
		case "first": {
			const r = exactly(v, ["kind"], "a first verdict")
			return r.kind === "malformed" ? r : read({ kind: "first" })
		}
		case "beside": {
			const r = exactly(v, ["committed", "kind"], "a beside verdict")
			if (r.kind === "malformed") {
				return r
			}
			const { committed } = r.value
			return isCount(committed)
				? read({ kind: "beside", committed })
				: malformed("a beside verdict's committed is no ordinal")
		}
		case "retiring": {
			const r = exactly(v, ["committed", "conflicts", "kind"], "a retiring verdict")
			if (r.kind === "malformed") {
				return r
			}
			const { committed, conflicts } = r.value
			if (!isCount(committed) || !Array.isArray(conflicts)) {
				return malformed("a retiring verdict's committed is no ordinal, or its conflicts no array")
			}
			const items: ReadonlyArray<unknown> = conflicts
			const out: Array<BesideConflict> = []
			for (const item of items) {
				const one = readConflict(item)
				if (one.kind === "malformed") {
					return one
				}
				out.push(one.value)
			}
			const [first, ...rest] = out
			return first === undefined
				? malformed("a retiring verdict names no conflict")
				: read({ kind: "retiring", committed, conflicts: [first, ...rest] })
		}
		default:
			return malformed("a verdict is neither first, beside nor retiring")
	}
}

const readMigrations = (v: JsonRecord): Read<Answer> => {
	const r = exactly(v, ["kind", "migrations"], "migrations")
	if (r.kind === "malformed") {
		return r
	}
	const m = readRooted(r.value["migrations"], "migrations", "change", readChange)
	if (m.kind === "malformed") {
		return m
	}
	const [first, ...rest] = m.value.map((x) => ({ root: x.root, change: x.value }))
	return first === undefined
		? malformed("migrations names no installation")
		: read({ kind: "migrations", migrations: [first, ...rest] })
}

const readPlans = (v: JsonRecord): Read<Answer> => {
	const r = exactly(v, ["kind", "plans"], "plans")
	if (r.kind === "malformed") {
		return r
	}
	const p = readRooted(r.value["plans"], "plans", "verdict", readVerdict)
	if (p.kind === "malformed") {
		return p
	}
	const [first, ...rest] = p.value.map((x) => ({ root: x.root, verdict: x.value }))
	return first === undefined
		? malformed("plans names no installation")
		: read({ kind: "plans", plans: [first, ...rest] })
}

const readRefused = (v: JsonRecord): Read<Answer> => {
	const r = exactly(v, ["kind", "refusals"], "refused")
	if (r.kind === "malformed") {
		return r
	}
	const refusals = r.value["refusals"]
	if (!Array.isArray(refusals)) {
		return malformed("refusals is no array")
	}
	const items: ReadonlyArray<unknown> = refusals
	const out: Array<EngineRefusal> = []
	for (const item of items) {
		const one = readRefusal(item)
		if (one.kind === "malformed") {
			return one
		}
		out.push(one.value)
	}
	const [first, ...rest] = out
	return first === undefined
		? malformed("refused with no refusal")
		: read({ kind: "refused", refusals: [first, ...rest] })
}

const readUnreadable = (v: JsonRecord): Read<Answer> => {
	const r = exactly(v, ["code", "kind", "message", "path"], "unreadable")
	if (r.kind === "malformed") {
		return r
	}
	const { code, message, path } = r.value
	return (code === "GZ0001" || code === "GZ0002") &&
		typeof message === "string" &&
		typeof path === "string"
		? read({ kind: "unreadable", code, path, message })
		: malformed("unreadable's members are malformed")
}

const readIce = (v: JsonRecord): Read<Answer> => {
	const r = exactly(v, ["kind", "message"], "ice")
	if (r.kind === "malformed") {
		return r
	}
	const { message } = r.value
	return typeof message === "string"
		? read({ kind: "ice", message })
		: malformed("ice's message is no string")
}

/** Reads one answer line (without its newline). */
export const readAnswer = (line: string): Read<Answer> => {
	const parsed = readCanonical(line)
	if (parsed.kind === "malformed") {
		return parsed
	}
	const envelope = exactly(parsed.value, ["answer", "format", "version"], "the answer line")
	if (envelope.kind === "malformed") {
		return envelope
	}
	if (
		envelope.value["format"] !== "grizzle.engine.answer" ||
		envelope.value["version"] !== protocolVersion
	) {
		return malformed(`not grizzle.engine.answer version ${protocolVersion}`)
	}
	const answer = envelope.value["answer"]
	if (!isRecord(answer)) {
		return malformed("the answer is no object")
	}
	switch (answer["kind"]) {
		case "generated":
			return readGenerated(answer)
		case "migrations":
			return readMigrations(answer)
		case "plans":
			return readPlans(answer)
		case "refused":
			return readRefused(answer)
		case "unreadable":
			return readUnreadable(answer)
		case "ice":
			return readIce(answer)
		default:
			return malformed("no answer of kind generated, migrations, plans, refused, unreadable or ice")
	}
}

const installedMembers = (i: Installed): string =>
	`"history":${historyText(i.history)},"input":${i.input},"installer":${jsonString(i.installer)},"planAdvice":${jsonString(i.planAdvice)}`

const retireText = (r: RetireDeclaration): string =>
	r.kind === "none" ? `{"kind":"none"}` : `{"kind":"predecessor","ordinal":${String(r.ordinal)}}`

const stepText = (s: DataStep): string =>
	`{"args":[${s.args.map(jsonString).join(",")}],"claims":${jsonString(s.claims)},"principal":${jsonString(s.principal)},"program":${jsonString(s.program)}}`

/** Canonical JSON serialization of an installation's committed history, as carried by engine requests. */
export const historyText = (h: HistoryText): string => {
	switch (h.kind) {
		case "fresh":
			return `{"kind":"fresh"}`
		case "installed":
			return `{"kind":"installed","snapshot":${h.snapshot}}`
		case "following":
			return `{"kind":"following","previous":${h.previous},"snapshot":${h.snapshot}}`
		case "followingWithAncestors":
			return `{"ancestors":[${h.ancestors.join(",")}],"kind":"following","previous":${h.previous},"snapshot":${h.snapshot}}`
	}
}

/** An authorization entry's canonical text, as the request's sets hold it. */
export const dropText = (name: string): string => jsonString(name)
export const fillText = (f: { readonly column: string; readonly value: string }): string =>
	`{"column":${jsonString(f.column)},"value":${f.value}}`
export const renameText = (r: { readonly from: string; readonly to: string }): string =>
	`{"from":${jsonString(r.from)},"to":${jsonString(r.to)}}`
export const reshapeText = (name: string): string => jsonString(name)

/** A set's elements: their canonical texts, each once, in code point order (the request's `$.<set>[i]` is the i-th). */
export const setElements = (texts: ReadonlyArray<string>): ReadonlyArray<string> =>
	[...new Set(texts)].toSorted(compareText)

const authorizationText = (a: Authorization): string =>
	`{"contract":${a.contract ? "true" : "false"},"drops":[${setElements(a.drops.map(dropText)).join(",")}],"fills":[${setElements(a.fills.map(fillText)).join(",")}],"renames":[${setElements(a.renames.map(renameText)).join(",")}],"reshapes":[${setElements(a.reshapes.map(reshapeText)).join(",")}]}`

/**
 * A request's line (without its newline), written in canonical order around texts that are canonical already (compile
 * inputs, snapshots, fill values, external catalogs); the caller orders installations and external catalogs by root.
 */
export const requestLineWithExternal = (
	request: Request,
	externalCatalogs: ReadonlyArray<string>
): string => {
	const extMember =
		externalCatalogs.length === 0 ? "" : `"externalCatalogs":[${externalCatalogs.join(",")}],`
	const body = ((): string => {
		switch (request.kind) {
			case "generate":
				return `{${extMember}"installations":[${request.installations.map((i) => `{${installedMembers(i)}}`).join(",")}],"kind":"generate"}`
			case "migrateNew":
				return `{"authorization":${authorizationText(request.authorization)},${extMember}"installations":[${request.installations
					.map(
						(i) =>
							`{"folder":${jsonString(i.folder)},${installedMembers(i.installed)},"retirePredecessor":${retireText(i.retirePredecessor)},"steps":[${i.steps.map(stepText).join(",")}]}`
					)
					.join(",")}],"kind":"migrateNew"}`
			case "plan":
				return `{"authorization":${authorizationText(request.authorization)},${extMember}"installations":[${request.installations
					.map(
						(i) =>
							`{${installedMembers(i.installed)},"retirePredecessor":${retireText(i.retirePredecessor)},"steps":[${i.steps.map(stepText).join(",")}]}`
					)
					.join(",")}],"kind":"plan"}`
			case "cross":
				return `{"kind":"cross","root":${jsonString(request.root)},"snapshot":${request.snapshot},"source":${crossSourceText(request.source)}}`
		}
	})()
	return `{"format":"grizzle.engine.request","request":${body},"version":${protocolVersion}}`
}

/** A request's line with no external catalogs. */
export const requestLine = (request: Request): string => requestLineWithExternal(request, [])

/**
 * How a v1 column is stored, as the database's catalogue holds it: a base type (pg_type.typname), or a domain (its
 * schema and name) over a base type (the typname its chain of domains ends at).
 */
export type V1Stored =
	| { readonly kind: "base"; readonly base: string }
	| {
			readonly kind: "domain"
			readonly schema: string
			readonly name: string
			readonly base: string
	  }
	| {
			readonly kind: "variant"
			readonly schema: string
			readonly name: string
			readonly base: string
			readonly fields: ReadonlyArray<{ readonly column: string; readonly type: string }>
	  }

/** One H14 chain, witnessed by an owner's foreign key and the member's self reference to the same key. */
interface V1Chain extends Pick<V1Family, "count" | "keys" | "owner" | "sums"> {
	readonly head: ReadonlyArray<string>
	readonly link: ReadonlyArray<string>
	readonly target: ReadonlyArray<string>
}
const namesText = (xs: ReadonlyArray<string>) => `[${xs.map(jsonString).join(",")}]`
const chainText = (c: V1Chain) =>
	`{"count":${jsonString(c.count)},"head":${namesText(c.head)},"keys":${namesText(c.keys)},"link":${namesText(c.link)},"owner":${jsonString(c.owner)},"sums":[${c.sums.map((s) => `{"parents":${namesText(s.parents)},"step":${jsonString(s.step)},"total":${jsonString(s.total)}}`).join(",")}],"target":${namesText(c.target)}}`
const chainsText = (r: V1Relation) =>
	r.chains.length === 0 ? "" : `"chains":[${r.chains.map(chainText).join(",")}],`

/** A v1 relation: where it stands and its name (the v1 snapshot's), its table and its columns in the catalogue's order. */
export interface V1Relation {
	readonly chains: ReadonlyArray<V1Chain>
	readonly relation: string
	readonly schema: string
	readonly table: string
	/** Each column, and whether the catalogue generates it (pg_attribute.attgenerated = 's'). */
	readonly columns: ReadonlyArray<{
		readonly column: string
		readonly generation: "plain" | "generated"
		readonly stored: V1Stored
	}>
}

/** Positions are codes. H14 leaves a hole without a handle when a name is removed. */
const h14Format = "14:863d47e543f2048983e64ab0cca07d2a8c2cf4e02e1837d188605b9e3dffa98b"

type V1Slot =
	| { readonly kind: "live" | "retired"; readonly handle: string }
	| { readonly kind: "hole" }

export interface V1Roster {
	readonly name: string
	readonly slots: ReadonlyArray<V1Slot>
}

/** What the v1 snapshot states that a crossing reads: its format, layers, relations' tables and rosters. */
export interface V1Snapshot {
	readonly families: ReadonlyArray<V1Family>
	readonly format: string
	/** Schema to layer name, in declaration order, including layers without stored relations. */
	readonly layers: ReadonlyMap<string, string>
	/** Each relation's schema, table and name. */
	readonly tables: ReadonlyArray<{
		readonly schema: string
		readonly table: string
		readonly relation: string
	}>
	readonly rosters: ReadonlyArray<V1Roster>
}

/** Read the declared v1 fields in their recorded order. Its file need not use the Next wire format. */
export const readV1Snapshot = (text: string): Read<V1Snapshot> => {
	const parsed = readJson(text)
	if (parsed.tag === "Refused") {
		return malformed("no v1 snapshot: not JSON")
	}
	const value = parsed.value
	if (!isObject(value)) {
		return malformed("no v1 snapshot: not an object")
	}
	const format = value.members.get("format")
	const levels = value.members.get("levels")
	const derived = value.members.get("derived")
	const rosters = value.members.get("rosters")
	if (
		typeof format !== "string" ||
		levels === undefined ||
		!isArray(levels) ||
		derived === undefined ||
		!isObject(derived) ||
		rosters === undefined ||
		!isObject(rosters)
	) {
		return malformed("no v1 snapshot: it states no format, levels (an array), derived and rosters")
	}
	const layers = new Map<string, string>()
	const names = new Set<string>()
	for (const level of levels.items) {
		if (!isObject(level)) {
			return malformed("a v1 level is no object")
		}
		const name = level.members.get("name")
		const schema = level.members.get("schema")
		if (typeof name !== "string" || typeof schema !== "string") {
			return malformed("a v1 level states no name and schema")
		}
		if (layers.has(schema)) {
			return malformed(`the v1 snapshot repeats schema ${jsonString(schema)}`)
		}
		if (names.has(name)) {
			return malformed(`the v1 snapshot repeats layer ${jsonString(name)}`)
		}
		layers.set(schema, name)
		names.add(name)
	}
	const byTable = derived.members.get("tables")
	if (byTable === undefined || !isObject(byTable)) {
		return malformed("the v1 snapshot states no derived.tables")
	}
	const tables: Array<{ schema: string; table: string; relation: string }> = []
	for (const [schema, ts] of byTable.members) {
		if (!isObject(ts)) {
			return malformed(`derived.tables.${schema} is no object`)
		}
		for (const [table, t] of ts.members) {
			const relation = isObject(t) ? t.members.get("relation") : undefined
			if (typeof relation !== "string") {
				return malformed(`derived.tables.${schema}.${table} states no relation`)
			}
			tables.push({ schema, table, relation })
		}
	}
	const rostersRead: Array<V1Roster> = []
	for (const [name, slots] of rosters.members) {
		if (!isArray(slots)) {
			return malformed(`the roster ${name} is no array`)
		}
		const entries: Array<V1Slot> = []
		for (const slot of slots.items) {
			if (!isObject(slot)) {
				return malformed(`the roster ${name} holds a slot of no handle and kind`)
			}
			const handle = slot.members.get("handle")
			const kind = slot.members.get("kind")
			if (format === h14Format && kind === "hole" && slot.members.size === 1) {
				entries.push({ kind })
				continue
			}
			if (
				typeof handle !== "string" ||
				(kind !== "live" && (format === h14Format || kind !== "retired"))
			) {
				return malformed(`the roster ${name} holds a slot of no handle and kind`)
			}
			entries.push({ kind, handle })
		}
		rostersRead.push({ name, slots: entries })
	}
	return read({
		format,
		layers,
		tables,
		rosters: rostersRead,
		families: format === h14Format ? countedFamilies(value, levels.items, tables) : []
	})
}

/**
 * A crossing's v1 source (Grizzle.Migrate.Crossing): the v1 snapshot's format (which declared source it is), its
 * relations with the catalogue's columns, its rosters, the author's renames of v1 layers to Next ones, explicit
 * newly-empty Next base relations, and explicit v1-to-Next stored derived pairings.
 */
export interface CrossSource extends Pick<V1Snapshot, "format" | "layers" | "rosters"> {
	/** Explicitly paired v1 stored table and Next stored derived table verified equal in 02-verify.sql. */
	readonly derivedPairs: ReadonlyArray<{
		readonly nextSchema: string
		readonly nextTable: string
		readonly v1Schema: string
		readonly v1Table: string
	}>
	/** Next base relations explicitly declared newly empty (no v1 source). */
	readonly emptyNext: ReadonlyArray<{ readonly layer: string; readonly relation: string }>
	/** Each Next login and the v1 login it replaces, by role name: the crossing proves the v1 login can no longer reach the moved data. */
	readonly logins: ReadonlyArray<{ readonly from: string; readonly to: string }>
	readonly relations: ReadonlyArray<V1Relation>
	readonly renames: ReadonlyArray<{ readonly from: string; readonly to: string }>
}

const storedText = (s: V1Stored): string => {
	switch (s.kind) {
		case "base":
			return `{"base":${jsonString(s.base)},"kind":"base"}`
		case "domain":
			return `{"base":${jsonString(s.base)},"kind":"domain","name":${jsonString(s.name)},"schema":${jsonString(s.schema)}}`
		case "variant":
			return `{"base":${jsonString(s.base)},"fields":[${s.fields.map((f) => `{"column":${jsonString(f.column)},"type":${jsonString(f.type)}}`).join(",")}],"kind":"variant","name":${jsonString(s.name)},"schema":${jsonString(s.schema)}}`
	}
}

/** A crossing source's canonical text. */
export const crossSourceText = (s: CrossSource): string =>
	`{"derivedPairs":[${s.derivedPairs
		.map(
			(p) =>
				`{"nextSchema":${jsonString(p.nextSchema)},"nextTable":${jsonString(p.nextTable)},"v1Schema":${jsonString(p.v1Schema)},"v1Table":${jsonString(p.v1Table)}}`
		)
		.join(",")}],"emptyNext":[${s.emptyNext
		.map((e) => `{"layer":${jsonString(e.layer)},"relation":${jsonString(e.relation)}}`)
		.join(
			","
		)}],"format":${jsonString(s.format)},"layers":[${[...s.layers].map(([schema, name]) => `{"name":${jsonString(name)},"schema":${jsonString(schema)}}`).join(",")}],"logins":[${s.logins.map(renameText).join(",")}],"relations":[${s.relations
		.map(
			(r) =>
				`{${chainsText(r)}"columns":[${r.columns.map((c) => `{"column":${jsonString(c.column)},"generation":${jsonString(c.generation)},"stored":${storedText(c.stored)}}`).join(",")}],"relation":${jsonString(r.relation)},"schema":${jsonString(r.schema)},"table":${jsonString(r.table)}}`
		)
		.join(",")}],"renames":[${s.renames.map(renameText).join(",")}],"rosters":[${s.rosters
		.map(
			(r) =>
				`{"name":${jsonString(r.name)},"slots":[${r.slots.map((x) => (x.kind === "hole" ? '{"kind":"hole"}' : `{"handle":${jsonString(x.handle)},"kind":${jsonString(x.kind)}}`)).join(",")}]}`
		)
		.join(",")}]}`
