/**
 * The engine's protocol, the one statement of it: the contract between the `grizzle` command line (packages/cli) and
 * `grizzle-compile` (compiler/compile), formats `grizzle.engine.request` and `grizzle.engine.answer`, version 2.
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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import { framed } from "@bjornpagen/grizzle-text/framing"
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import { framed } from "@bjornpagen/grizzle-text/framing"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import { framed } from "@bjornpagen/grizzle-text/framing"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import { framed } from "@bjornpagen/grizzle-text/framing"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import {
	canonicalJson,
	compareCodePoints,
	type Json,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	readJson,
	writeJson
} from "@bjornpagen/grizzle-text/json"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	isArray,
	isObject,
	readJson,
	writeJson
} from "@bjornpagen/grizzle-text/json"
import { sha256 } from "@bjornpagen/grizzle-text/sha256"

/** The installation contract id, over the ordered login names and their decoded member digests. */
export const contractId = (
	members: ReadonlyArray<Readonly<{ login: string; member: Uint8Array }>>
): string => {
	const encoder = new TextEncoder()
	return sha256(framed(members.flatMap((m) => [encoder.encode(m.login), m.member]))).toHex()
}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

/** The version both line formats carry; a reader reads exactly its own. */
export const protocolVersion = 2

/** A non-empty sequence. */
export type NonEmpty<A> = readonly [A, ...Array<A>]

/**
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
 * An installation's history, read by the command line from `migrations/<root>/snapshot.json`: none yet (no folder),
 * or the committed snapshot's canonical text, the engine's own format. A folder holding no snapshot, or a snapshot that
 * is no canonical JSON text, is refused by the command line before any request.
=======
 * An installation's last two committed folders, as canonical snapshot texts. No folders is fresh, the first folder
 * alone is installed (generation zero), every later folder follows its immediate predecessor. A folder without a
 * snapshot or out of sequence is refused by the command line before any request.
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
 * An installation's last two committed folders, as canonical snapshot texts. No folders is fresh, the first folder
 * alone is installed (generation zero), every later folder follows its immediate predecessor. A folder without a
 * snapshot or out of sequence is refused by the command line before any request.
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
 * An installation's last two committed folders, as canonical snapshot texts. No folders is fresh, the first folder
 * alone is installed (generation zero), every later folder follows its immediate predecessor. A folder without a
 * snapshot or out of sequence is refused by the command line before any request.
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
 * An installation's last two committed folders, as canonical snapshot texts. No folders is fresh, the first folder
 * alone is installed (generation zero), every later folder follows its immediate predecessor. A folder without a
 * snapshot or out of sequence is refused by the command line before any request.
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 */
export type HistoryText =
	| { readonly kind: "fresh" }
	| { readonly kind: "installed"; readonly snapshot: string }
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
	| { readonly kind: "following"; readonly previous: string; readonly snapshot: string }
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	| { readonly kind: "following"; readonly previous: string; readonly snapshot: string }
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	| { readonly kind: "following"; readonly previous: string; readonly snapshot: string }
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	| { readonly kind: "following"; readonly previous: string; readonly snapshot: string }
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

/**
 * What the author declares that no schema can state, for migrateNew and plan, request-wide: renames (`--rename
 * <from>=<to>`), drops (`--drop <name>`) and values for an attribute added to a relation that holds tuples (`--fill
 * <column>=<literal>`). Names are the schema's own identifiers joined by `.`, `<schema>.<relation>` or
 * `<schema>.<relation>.<attribute>`; a rename keeps its class; a fill's value is a Desc Value's canonical text. Each is
 * a set in canonical order; an entry no change uses is refused at its path.
 */
export interface Authorization {
	readonly renames: ReadonlyArray<{ readonly from: string; readonly to: string }>
	readonly drops: ReadonlyArray<string>
	readonly fills: ReadonlyArray<{ readonly column: string; readonly value: string }>
}

/**
 * A request, one of three kinds, every installation of the project in one request, ascending by root, each once:
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
 * - generate: every installation's compile input (its canonical text; packages/schema's CompileInput, carrying the
 *   imported installations' interface record verbatim, each in `interfaces`). Generated names are content-addressed, so it
 *   reads no history and its Turbo key holds no migration. Answered by `generated`.
 * - migrateNew: each installation's input, history and the folder its draft is written as, `<n>_<name>` (n one more
 *   than the highest committed ordinal, 1 on a fresh history), with the authorization. Answered by `migrations`.
 * - plan: each installation's input and history, with the authorization: whether applying the drafts keeps every
 *   object a running binding still uses. Answered by `plans`.
 * Any kind may instead be answered `refused`, `unreadable` or `ice`.
 */
export type Request =
	| { readonly kind: "generate"; readonly inputs: NonEmpty<string> }
	| {
			readonly kind: "migrateNew"
			readonly installations: NonEmpty<{
				readonly input: string
				readonly history: HistoryText
				readonly folder: string
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * - generate: every installation (Installed): its compile input (its canonical text; packages/schema's CompileInput,
 *   carrying the imported installations' interface record verbatim, each in `interfaces`), its history, whose committed
 *   snapshot holds the codebook every generated codec prints, the project's installer and its plan-advice switch. Answered by
 *   `generated`.
 * - migrateNew: each installation and the folder its draft is written as, `<n>_<name>` (n one more than the highest
 *   committed ordinal, 1 on a fresh history), with the authorization. Answered by `migrations`.
 * - plan: each installation, with the authorization: whether applying the drafts keeps every object a running binding
 *   still uses. Answered by `plans`.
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			}>
			readonly authorization: Authorization
	  }
	| {
			readonly kind: "plan"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
			readonly installations: NonEmpty<{ readonly input: string; readonly history: HistoryText }>
			readonly authorization: Authorization
	  }
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			readonly installations: NonEmpty<{
				readonly installed: Installed
				readonly retirePredecessor: RetireDeclaration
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
 * A data step of a `migrateNew` installation (its `steps`, in the author's order): a call of the write program named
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

/** A schema module's generated pair, one member so half a pair cannot be answered: `<m>.g.js` and `<m>.g.d.ts`. */
export interface ModuleOutput {
	readonly module: string
	readonly js: string
	readonly dts: string
}

export const documentKinds = ["mcp", "openapi"] as const
export type DocumentKind = (typeof documentKinds)[number]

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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/**
 * An installation's publications, the file `publications/<root>.json`: each publication it serves with its relation and
 * the digest of its definition (Check.Installation publicationDefinition, the one GZ1110 compares), which an importing
 * installation pins. Answered only for an installation that publishes.
 */
export interface Publications {
	readonly root: string
	readonly text: string
}

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
	| { readonly kind: "source"; readonly path: string }
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	| { readonly kind: "source"; readonly path: string }
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	| { readonly kind: "source"; readonly path: string }
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	| { readonly kind: "source"; readonly path: string }
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

/** One of the author's mistakes: its code (`GZ` and four digits, never GZ0001 or GZ0002, which are unreadable's), where it is, and its message. */
export interface EngineRefusal {
	readonly code: string
	readonly at: At
	readonly message: string
}

/**
 * An installation's interface record after a folder: the `grizzle.interface` record (the canonical value of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
 * `migrations/<root>/interface.json`, packages/schema's codec), or none when it exports nothing (no file; a committed
 * one is deleted). The engine is its one author: the command line writes it, never computes it.
=======
 * `migrations/<root>/<folder>/interface.json`, packages/schema's codec), or none when it exports nothing.
 * The engine is its one author: the command line writes it, never computes it.
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
 * `migrations/<root>/<folder>/interface.json`, packages/schema's codec), or none when it exports nothing.
 * The engine is its one author: the command line writes it, never computes it.
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
 * `migrations/<root>/<folder>/interface.json`, packages/schema's codec), or none when it exports nothing.
 * The engine is its one author: the command line writes it, never computes it.
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
 * `migrations/<root>/<folder>/interface.json`, packages/schema's codec), or none when it exports nothing.
 * The engine is its one author: the command line writes it, never computes it.
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 */
export type Published =
	| { readonly kind: "exports"; readonly record: string }
	| { readonly kind: "none" }

/**
 * One installation's draft: unchanged, or a new folder: its files (each one path segment, written as
 * `migrations/<root>/<folder>/<path>`, ascending by path, each once), the snapshot after it (written as
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
 * `migrations/<root>/snapshot.json`) and its interface record. On the wire the snapshot and the record are JSON objects
=======
 * `migrations/<root>/<folder>/snapshot.json`) and its interface record. On the wire the snapshot and the record are JSON objects
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
 * `migrations/<root>/<folder>/snapshot.json`) and its interface record. On the wire the snapshot and the record are JSON objects
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
 * `migrations/<root>/<folder>/snapshot.json`) and its interface record. On the wire the snapshot and the record are JSON objects
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
 * `migrations/<root>/<folder>/snapshot.json`) and its interface record. On the wire the snapshot and the record are JSON objects
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

/** Whether applying an installation's drafts keeps every object a running binding still uses. */
export type Verdict =
	| { readonly kind: "compatible" }
	| { readonly kind: "breaking"; readonly objects: NonEmpty<string> }

/**
 * An answer:
 * - generated: every output of a generate run, each list ascending and each member once (modules by module, documents
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
 *   by kind, root and name, admin by root, reports by root and name); every path is built from a root the request
=======
 *   by kind, root and name, admin and publications by root, reports by root and name); every path is built from a root the request
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
 *   by kind, root and name, admin and publications by root, reports by root and name); every path is built from a root the request
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
 *   by kind, root and name, admin and publications by root, reports by root and name); every path is built from a root the request
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
 *   by kind, root and name, admin and publications by root, reports by root and name); every path is built from a root the request
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
			readonly documents: ReadonlyArray<Document>
			readonly admin: ReadonlyArray<Admin>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
			readonly publications: ReadonlyArray<Publications>
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
			readonly publications: ReadonlyArray<Publications>
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
			readonly publications: ReadonlyArray<Publications>
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
			readonly publications: ReadonlyArray<Publications>
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
export const jsonString = (text: string): string => writeJson(text)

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

const isNfc = (text: string): boolean => text.isWellFormed() && text.normalize("NFC") === text

/** Whether a number's text is a safe integer's canonical text: no sign on zero, no leading zero, no fraction. */
const isCanonicalInteger = (text: string): boolean => {
	const n = Number(text)
	return Number.isSafeInteger(n) && `${n}` === text && text !== "-0"
}

/**
 * The plain value of JSON a canonical text holds (docs/desc.md section 1): no null, integers in the safe range, every
 * string and key NFC; anything else malformed, naming the path of the first offending node.
 */
const plainOf = (v: Json, path: string): Read<unknown> => {
	if (typeof v === "boolean") {
		return read(v)
	}
	if (typeof v === "string") {
		return isNfc(v) ? read(v) : malformed(`${path} is no NFC string`)
	}
	switch (v.tag) {
		case "JsonNull":
			return malformed(`${path} is null`)
		case "JsonNumber":
			return isCanonicalInteger(v.text)
				? read(Number(v.text))
				: malformed(`${path} is no safe integer`)
		case "JsonArray": {
			const items: Array<unknown> = []
			for (const [i, item] of v.items.entries()) {
				const one = plainOf(item, `${path}[${i}]`)
				if (one.kind === "malformed") {
					return one
				}
				items.push(one.value)
			}
			return read(items)
		}
		case "JsonObject": {
			const members: Array<readonly [string, unknown]> = []
			for (const [k, member] of v.members) {
				if (!isNfc(k)) {
					return malformed(`${path} holds a key that is no NFC string`)
				}
				const one = plainOf(member, `${path}.${k}`)
				if (one.kind === "malformed") {
					return one
				}
				members.push([k, one.value])
			}
			return read(Object.fromEntries(members))
		}
	}
}

/**
 * Reads `text` as one canonical JSON text (members in code point order, no whitespace, no null, safe integers, NFC
 * strings), to its plain value.
 */
export const readCanonical = (text: string): Read<unknown> => {
	const parsed = readJson(text)
	if (parsed.tag === "Refused") {
		return malformed(`not JSON: ${parsed.fault.fault} at ${parsed.fault.at}`)
	}
	return canonicalJson(parsed.value) === text
		? plainOf(parsed.value, "$")
		: malformed("not canonical JSON")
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
		default:
			return malformed("a refusal's at is no node, snapshot or authorization")
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
const readAdmin = (v: unknown): Read<Admin> => {
	const r = exactly(v, ["root", "text"], "an admin module")
	if (r.kind === "malformed") {
		return r
	}
	const { root, text } = r.value
	return isSegment(root) && typeof text === "string"
		? read({ root, text })
		: malformed("an admin module's members are no strings")
}
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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

const readGenerated = (v: JsonRecord): Read<Answer> => {
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	const r = exactly(v, ["admin", "documents", "kind", "modules", "reports"], "generated")
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	const r = exactly(
		v,
		["admin", "documents", "kind", "modules", "publications", "reports"],
		"generated"
	)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	if (r.kind === "malformed") {
		return r
	}
	const modules = readSeq(r.value["modules"], "modules", readModule, (m) => [m.module])
	if (modules.kind === "malformed") {
		return modules
	}
	const documents = readSeq(r.value["documents"], "documents", readDocument, (d) => [
		d.kind,
		d.root,
		d.name
	])
	if (documents.kind === "malformed") {
		return documents
	}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	const admin = readSeq(r.value["admin"], "admin", readAdmin, (a) => [a.root])
	if (admin.kind === "malformed") {
		return admin
	}
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	const reports = readSeq(r.value["reports"], "reports", readReport, (p) => [p.root, p.name])
	if (reports.kind === "malformed") {
		return reports
	}
	return read({
		kind: "generated",
		modules: modules.value,
		documents: documents.value,
		admin: admin.value,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
		publications: publications.value,
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
		publications: publications.value,
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
		publications: publications.value,
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
		publications: publications.value,
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

const readVerdict = (v: unknown): Read<Verdict> => {
	if (!isRecord(v)) {
		return malformed("a verdict is no object")
	}
	if (v["kind"] === "compatible") {
		const r = exactly(v, ["kind"], "a compatible verdict")
		return r.kind === "malformed" ? r : read({ kind: "compatible" })
	}
	const r = exactly(v, ["kind", "objects"], "a breaking verdict")
	if (r.kind === "malformed") {
		return r
	}
	const objects = r.value["objects"]
	if (r.value["kind"] !== "breaking" || !Array.isArray(objects)) {
		return malformed("a verdict is neither compatible nor breaking")
	}
	const items: ReadonlyArray<unknown> = objects
	const names = items.filter((o): o is string => typeof o === "string")
	const [first, ...rest] = names
	return first === undefined || names.length !== items.length
		? malformed("a breaking verdict names no objects, or one that is no string")
		: read({ kind: "breaking", objects: [first, ...rest] })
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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
const historyText = (h: HistoryText): string =>
	h.kind === "fresh" ? `{"kind":"fresh"}` : `{"kind":"installed","snapshot":${h.snapshot}}`
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
const installedMembers = (i: Installed): string =>
	`"history":${historyText(i.history)},"input":${i.input},"installer":${jsonString(i.installer)},"planAdvice":${jsonString(i.planAdvice)}`

const retireText = (r: RetireDeclaration): string =>
	r.kind === "none" ? `{"kind":"none"}` : `{"kind":"predecessor","ordinal":${String(r.ordinal)}}`

const stepText = (s: DataStep): string =>
	`{"args":[${s.args.map(jsonString).join(",")}],"claims":${jsonString(s.claims)},"principal":${jsonString(s.principal)},"program":${jsonString(s.program)}}`

const historyText = (h: HistoryText): string => {
	switch (h.kind) {
		case "fresh":
			return `{"kind":"fresh"}`
		case "installed":
			return `{"kind":"installed","snapshot":${h.snapshot}}`
		case "following":
			return `{"kind":"following","previous":${h.previous},"snapshot":${h.snapshot}}`
	}
}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

/** An authorization entry's canonical text, as the request's sets hold it. */
export const dropText = (name: string): string => jsonString(name)
export const fillText = (f: { readonly column: string; readonly value: string }): string =>
	`{"column":${jsonString(f.column)},"value":${f.value}}`
export const renameText = (r: { readonly from: string; readonly to: string }): string =>
	`{"from":${jsonString(r.from)},"to":${jsonString(r.to)}}`

/** A set's elements: their canonical texts, each once, in code point order (the request's `$.<set>[i]` is the i-th). */
export const setElements = (texts: ReadonlyArray<string>): ReadonlyArray<string> =>
	[...new Set(texts)].toSorted(compareText)

const authorizationText = (a: Authorization): string =>
	`{"drops":[${setElements(a.drops.map(dropText)).join(",")}],"fills":[${setElements(a.fills.map(fillText)).join(",")}],"renames":[${setElements(a.renames.map(renameText)).join(",")}]}`

/**
 * A request's line (without its newline), written in canonical order around texts that are canonical already (compile
 * inputs, snapshots, fill values); the caller orders installations by root.
 */
export const requestLine = (request: Request): string => {
	const body = ((): string => {
		switch (request.kind) {
			case "generate":
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
				return `{"inputs":[${request.inputs.join(",")}],"kind":"generate"}`
=======
				return `{"installations":[${request.installations.map((i) => `{${installedMembers(i)}}`).join(",")}],"kind":"generate"}`
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
				return `{"installations":[${request.installations.map((i) => `{${installedMembers(i)}}`).join(",")}],"kind":"generate"}`
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
				return `{"installations":[${request.installations.map((i) => `{${installedMembers(i)}}`).join(",")}],"kind":"generate"}`
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
				return `{"installations":[${request.installations.map((i) => `{${installedMembers(i)}}`).join(",")}],"kind":"generate"}`
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			case "migrateNew":
				return `{"authorization":${authorizationText(request.authorization)},"installations":[${request.installations
					.map(
						(i) =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
							`{"folder":${jsonString(i.folder)},"history":${historyText(i.history)},"input":${i.input}}`
=======
							`{"folder":${jsonString(i.folder)},${installedMembers(i.installed)},"retirePredecessor":${retireText(i.retirePredecessor)},"steps":[${i.steps.map(stepText).join(",")}]}`
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
							`{"folder":${jsonString(i.folder)},${installedMembers(i.installed)},"retirePredecessor":${retireText(i.retirePredecessor)},"steps":[${i.steps.map(stepText).join(",")}]}`
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
							`{"folder":${jsonString(i.folder)},${installedMembers(i.installed)},"retirePredecessor":${retireText(i.retirePredecessor)},"steps":[${i.steps.map(stepText).join(",")}]}`
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
							`{"folder":${jsonString(i.folder)},${installedMembers(i.installed)},"retirePredecessor":${retireText(i.retirePredecessor)},"steps":[${i.steps.map(stepText).join(",")}]}`
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
					)
					.join(",")}],"kind":"migrateNew"}`
			case "plan":
				return `{"authorization":${authorizationText(request.authorization)},"installations":[${request.installations
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
					.map((i) => `{"history":${historyText(i.history)},"input":${i.input}}`)
					.join(",")}],"kind":"plan"}`
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
					.map(
						(i) =>
							`{${installedMembers(i.installed)},"retirePredecessor":${retireText(i.retirePredecessor)}}`
					)
					.join(",")}],"kind":"plan"}`
			case "cross":
				return `{"kind":"cross","root":${jsonString(request.root)},"snapshot":${request.snapshot},"source":${crossSourceText(request.source)}}`
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		}
	})()
	return `{"format":"grizzle.engine.request","request":${body},"version":${protocolVersion}}`
}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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

/** A v1 relation: where it stands and its name (the v1 snapshot's), its table and its columns in the catalogue's order. */
export interface V1Relation {
	readonly relation: string
	readonly schema: string
	readonly table: string
	readonly columns: ReadonlyArray<{ readonly column: string; readonly stored: V1Stored }>
}

/** A v1 enumeration's roster: each code's handle, by code, live or retired. */
export interface V1Roster {
	readonly name: string
	readonly slots: ReadonlyArray<{ readonly kind: "live" | "retired"; readonly handle: string }>
}

/** What the v1 snapshot states that a crossing reads: its format, layers, relations' tables and rosters. */
export interface V1Snapshot {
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
		const entries: Array<{ kind: "live" | "retired"; handle: string }> = []
		for (const slot of slots.items) {
			if (!isObject(slot)) {
				return malformed(`the roster ${name} holds a slot of no handle and kind`)
			}
			const handle = slot.members.get("handle")
			const kind = slot.members.get("kind")
			if (typeof handle !== "string" || (kind !== "live" && kind !== "retired")) {
				return malformed(`the roster ${name} holds a slot of no handle and kind`)
			}
			entries.push({ kind, handle })
		}
		rostersRead.push({ name, slots: entries })
	}
	return read({ format, layers, tables, rosters: rostersRead })
}

/**
 * A crossing's v1 source (compiler/ddl Migrate.Crossing): the v1 snapshot's format (which declared source it is), its
 * relations with the catalogue's columns, its rosters, and the author's renames of v1 layers to Next ones.
 */
export interface CrossSource extends Pick<V1Snapshot, "format" | "layers" | "rosters"> {
	/** Each Next login and the v1 login it replaces, by role name: the crossing proves the v1 login can no longer reach the moved data. */
	readonly logins: ReadonlyArray<{ readonly from: string; readonly to: string }>
	readonly relations: ReadonlyArray<V1Relation>
	readonly renames: ReadonlyArray<{ readonly from: string; readonly to: string }>
}

const storedText = (s: V1Stored): string =>
	s.kind === "base"
		? `{"base":${jsonString(s.base)},"kind":"base"}`
		: `{"base":${jsonString(s.base)},"kind":"domain","name":${jsonString(s.name)},"schema":${jsonString(s.schema)}}`

/** A crossing source's canonical text. */
export const crossSourceText = (s: CrossSource): string =>
	`{"format":${jsonString(s.format)},"layers":[${[...s.layers].map(([schema, name]) => `{"name":${jsonString(name)},"schema":${jsonString(schema)}}`).join(",")}],"logins":[${s.logins.map(renameText).join(",")}],"relations":[${s.relations
		.map(
			(r) =>
				`{"columns":[${r.columns.map((c) => `{"column":${jsonString(c.column)},"stored":${storedText(c.stored)}}`).join(",")}],"relation":${jsonString(r.relation)},"schema":${jsonString(r.schema)},"table":${jsonString(r.table)}}`
		)
		.join(",")}],"renames":[${s.renames.map(renameText).join(",")}],"rosters":[${s.rosters
		.map(
			(r) =>
				`{"name":${jsonString(r.name)},"slots":[${r.slots.map((x) => `{"handle":${jsonString(x.handle)},"kind":${jsonString(x.kind)}}`).join(",")}]}`
		)
		.join(",")}]}`
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
