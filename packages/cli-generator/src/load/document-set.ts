import {
	Array as Arr,
	Data,
	Effect,
	FileSystem,
	Option,
	Order,
	Path,
	Result,
	String as Str
} from "effect"
import type { Digest } from "effect/crypto"
import { loadBytes } from "#load/index.ts"
import type { Loaded } from "#load/index.ts"
import { LoadRefusal, readMemberFile, readOperatorFile, sameFile } from "#load/read.ts"
import type { VerifyOpened } from "#load/read.ts"
import { type DocumentUri, isDocumentUri } from "#model/brands.ts"
import { makeDiagnostic } from "#model/diagnostic.ts"
import { type Sha256Hex, sha256Hex } from "#model/digest.ts"
import { retrievalBase } from "#model/uri.ts"

/**
 * One `--document <uri>=<path>` pair: the retrieval URI the operator gives and the file that holds
 * the document.
 */
export interface DocumentPair {
	readonly path: string
	readonly uri: string
}

interface SetMember extends Loaded {
	readonly path: string
	/**
	 * The sha256 of the exact bytes parsed, computed once at load.
	 */
	readonly sha256: Sha256Hex
}

/**
 * The documents `$ref` may resolve over, keyed by retrieval URI (design 3.3).
 */
export interface DocumentSet {
	readonly documents: ReadonlyMap<DocumentUri, SetMember>
}

const messages = {
	"REF-16/duplicate-uri": "Two documents in the set share a retrieval URI.",
	"REF-16/outside-root": "A reference-root entry resolves outside the reference root.",
	"REF-16/relative-uri": "A document's retrieval URI is not an absolute URI.",
	"REF-16/unreadable-root": "The reference root or one of its entries cannot be read."
} as const

/** A `--document` value with no `=`, so no `<uri>=<path>` pair. */
class PairWithoutPath extends Data.TaggedError("PairWithoutPath")<{
	readonly value: string
}> {
	override get message(): string {
		return "a --document value is <uri>=<path>"
	}
}

/** Splits `<uri>=<path>` at the first `=`; a value with no `=` is no pair. */
export const parseDocumentPair = (value: string): Result.Result<DocumentPair, PairWithoutPath> =>
	Option.match(Str.indexOf("=")(value), {
		onNone: () => Result.fail(new PairWithoutPath({ value })),
		onSome: (split) =>
			Result.succeed({ path: Str.slice(split + 1)(value), uri: Str.slice(0, split)(value) })
	})

/** The `file:` URL of a path, the document a refusal names when no URI does; a path `toFileUrl` rejects is a defect. */
const fileDocument = (path: string): Effect.Effect<string, never, Path.Path> =>
	Effect.flatMap(Path.Path, (paths) =>
		Effect.map(paths.toFileUrl(path).pipe(Effect.orDie), (url) => url.href)
	)

/** The document a pair's refusal names: its URI when it is absolute, else the `file:` URL of its path. */
const pairDocument = (pair: DocumentPair): Effect.Effect<string, never, Path.Path> =>
	isDocumentUri(pair.uri) ? Effect.succeed(pair.uri) : fileDocument(pair.path)

/** Refuses with `code` under `document`, its hint the offending path. */
const refuseAt = Effect.fnUntraced(function* refuseAt(
	code: keyof typeof messages,
	document: string,
	path: string
): Effect.fn.Return<never, LoadRefusal> {
	const diagnostic = yield* makeDiagnostic({
		code,
		document,
		element: "document",
		hint: path,
		message: messages[code],
		openapi: "unknown",
		pointer: "",
		scope: "document",
		severity: "refusal",
		specSection: "https://spec.openapis.org/oas/v3.2.1.html#establishing-the-base-uri"
	})

	return yield* new LoadRefusal({ diagnostic })
})

/** Refuses `pair` with `code`, under the document it names (pairDocument). */
const refusePair = (code: keyof typeof messages, pair: DocumentPair) =>
	Effect.flatMap(pairDocument(pair), (document) => refuseAt(code, document, pair.path))

/** Refuses a reference-root path with `code`, under its `file:` URL: no URI names it. */
const refusePath = (code: keyof typeof messages, path: string) =>
	Effect.flatMap(fileDocument(path), (document) => refuseAt(code, document, path))

const withPath = (refusal: LoadRefusal, path: string): Effect.Effect<never, LoadRefusal> =>
	makeDiagnostic({ ...refusal.diagnostic, hint: path }).pipe(
		Effect.flatMap((diagnostic) =>
			Effect.fail(
				new LoadRefusal(
					refusal.offset === undefined ? { diagnostic } : { diagnostic, offset: refusal.offset }
				)
			)
		)
	)

const withPathOf = (path: string) => (refusal: LoadRefusal) => withPath(refusal, path)

/** Where the entry is read from: a file, by its path, or standard input, which is no file. */
export type EntrySource =
	| { readonly kind: "file"; readonly path: string }
	| { readonly kind: "stdin" }

/**
 * The entry the set is made beside: its retrieval URI, and where it is read from.
 */
interface SetEntry {
	readonly document: DocumentUri
	readonly source: EntrySource
}

/**
 * Where the entry stands on disk, which a member's own file is compared with: the real path of its file, or nowhere,
 * read from standard input or from a path that resolves to no real one.
 */
type EntryPlace = { readonly kind: "real"; readonly path: string } | { readonly kind: "nowhere" }

/** The members loaded so far, and the entry by its retrieval URI and where it stands on disk. */
interface Loading {
	readonly documents: Map<DocumentUri, SetMember>
	readonly entry: Readonly<{ document: DocumentUri; place: EntryPlace }>
}

/**
 * The directory whose JSON and YAML files are preloaded into the set (`--ref-root`, design 3.3, P10), or none, the set
 * holding only the documents given.
 */
export type RefRoot =
	| { readonly directory: string; readonly kind: "rooted" }
	| { readonly kind: "unrooted" }

/**
 * Whether `uri` names the resource `known` names, in the resolver's normal form, so that two
 * spellings (scheme or host case, `./`, a fragment) of one retrieval URI are one document.
 */
const sameResource = (uri: string, known: string): boolean =>
	retrievalBase(uri) === retrievalBase(known)

/**
 * Where a pair stands against the set: the entry itself (its exact URI over the entry's own file, as when
 * `--ref-root` holds the entry), so no member and never read; a duplicate (any other file under the entry's resource,
 * any spelling of it, or a resource a member already has), refused; or a new member. The entry is judged here once,
 * so the set never holds it.
 */
const standing = Effect.fnUntraced(function* standing(
	{ documents, entry }: Loading,
	uri: DocumentUri,
	path: string
): Effect.fn.Return<"duplicate" | "entry" | "member", never, FileSystem.FileSystem> {
	const fs = yield* FileSystem.FileSystem

	if (sameResource(uri, entry.document)) {
		const real = yield* Effect.option(fs.realPath(path))
		const { place } = entry
		const own = uri === entry.document && place.kind === "real" && Option.contains(real, place.path)

		return own ? "entry" : "duplicate"
	}

	return Arr.some(Arr.fromIterable(documents.keys()), (known) => sameResource(uri, known))
		? "duplicate"
		: "member"
})

/**
 * How a pair's file is read: as a path the operator named, or as a member a trust boundary
 * admitted, which `verify` checks once it is open.
 */
type ReadPair = (
	pair: DocumentPair,
	document: DocumentUri
) => Effect.Effect<Uint8Array, LoadRefusal, FileSystem.FileSystem>

const readOperatorPair: ReadPair = (pair, document) => readOperatorFile(pair.path, document)

const readAdmittedPair =
	(verify: VerifyOpened): ReadPair =>
	(pair, document) =>
		readMemberFile(pair.path, document, verify)

/**
 * Reads, parses and hashes the file of `pair` under `document`; a refusal names the pair's path.
 */
const readMember = Effect.fnUntraced(
	function* readMember(
		pair: DocumentPair,
		document: DocumentUri,
		read: ReadPair
	): Effect.fn.Return<SetMember, LoadRefusal, FileSystem.FileSystem | Digest.Digest> {
		const bytes = yield* read(pair, document)
		const loaded = yield* loadBytes(bytes, { document })
		const sha256 = yield* sha256Hex(bytes)

		return { ...loaded, path: pair.path, sha256 }
	},
	(effect, pair) => effect.pipe(Effect.catchTag("LoadRefusal", withPathOf(pair.path)))
)

/**
 * Adds `pair` to `loading`. The duplicate check reads `loading` when the Effect runs, and the
 * caller runs pairs in order, so each check sees every member loaded before it; no `Ref` or
 * `Effect.reduce` is needed.
 */
const loadPair = Effect.fnUntraced(function* loadPair(
	loading: Loading,
	pair: DocumentPair,
	read: ReadPair
): Effect.fn.Return<void, LoadRefusal, FileSystem.FileSystem | Path.Path | Digest.Digest> {
	const uri = Option.liftPredicate(pair.uri, isDocumentUri)

	if (Option.isNone(uri)) {
		return yield* refusePair("REF-16/relative-uri", pair)
	}

	const stands = yield* standing(loading, uri.value, pair.path)

	if (stands === "duplicate") {
		return yield* refusePair("REF-16/duplicate-uri", pair)
	}

	if (stands === "member") {
		const member = yield* readMember(pair, uri.value, read)

		loading.documents.set(uri.value, member)
	}

	return undefined
})

interface DocumentSetOptions {
	/** The entry the set is made beside (SetEntry); the set never holds it. */
	readonly entry: SetEntry
	/** The directory whose files are preloaded, or none (RefRoot). */
	readonly refRoot: RefRoot
}

const refRootExtensions: ReadonlySet<string> = new Set([".json", ".yaml", ".yml"])

const unreadable = (path: string) => refusePath("REF-16/unreadable-root", path)

const outsideRoot = (path: string) => refusePath("REF-16/outside-root", path)

/**
 * Resolves `relative` beneath `root` and returns the real path of the result. The lexical
 * `Path.resolveWithin` check refuses `..` escapes and absolute inputs; the `realPath` re-check
 * refuses a symlink whose target lies outside the real root.
 */
export const resolveUnderRoot = Effect.fnUntraced(function* resolveUnderRoot(
	root: string,
	relative: string
): Effect.fn.Return<string, LoadRefusal, FileSystem.FileSystem | Path.Path> {
	const path = yield* Path.Path
	const fs = yield* FileSystem.FileSystem
	const lexical = path.resolve(root, relative)
	const within = path.resolveWithin(root, relative)

	if (Option.isNone(within)) {
		return yield* outsideRoot(lexical)
	}

	const real = yield* fs.realPath(within.value).pipe(Effect.catch(() => unreadable(lexical)))
	const realRoot = yield* fs.realPath(root).pipe(Effect.catch(() => unreadable(root)))

	return Option.isSome(path.resolveWithin(realRoot, path.relative(realRoot, real)))
		? real
		: yield* outsideRoot(lexical)
})

/**
 * The opened handle must be the file at `real`, still inside the real root: after the open the
 * real path is re-resolved and `stat`ed by path, and that stat must match the handle (`sameFile`).
 * Together with the pre-open `stat` and `noFollow` (which refuses a symlink at the final
 * component) this closes the swap window between the pre-open `stat` and the open. The
 * post-open check is path-based, so a parent directory swapped between `realPath` and `stat`
 * remains possible (accepted risk, see design).
 */
const verify = Effect.fnUntraced(function* verify(
	realRoot: string,
	real: string,
	opened: FileSystem.File.Info
): Effect.fn.Return<void, LoadRefusal, FileSystem.FileSystem | Path.Path> {
	const path = yield* Path.Path
	const fs = yield* FileSystem.FileSystem
	const checked = yield* resolveUnderRoot(realRoot, path.relative(realRoot, real))
	const info = yield* fs.stat(checked).pipe(Effect.catch(() => unreadable(real)))
	const same = checked === real && info.type === "File" && sameFile(info, opened)

	return yield* same ? Effect.void : outsideRoot(real)
})

/**
 * `verify` as the loader's `VerifyOpened`, which admits only a `FileSystem` requirement, so the
 * caller's `path` service is provided to it here.
 */
const sameCheckedFile =
	(path: Path.Path, realRoot: string, real: string): VerifyOpened =>
	(opened) =>
		verify(realRoot, real, opened).pipe(Effect.provideService(Path.Path, path))

const preloadFile = Effect.fnUntraced(function* preloadFile(
	loading: Loading,
	realRoot: string,
	real: string
): Effect.fn.Return<void, LoadRefusal, FileSystem.FileSystem | Path.Path | Digest.Digest> {
	const path = yield* Path.Path
	const uri = (yield* path.toFileUrl(real).pipe(Effect.orDie)).href

	yield* loadPair(
		loading,
		{ path: real, uri },
		readAdmittedPair(sameCheckedFile(path, realRoot, real))
	)
})

const preloadRoot = Effect.fnUntraced(function* preloadRoot(
	loading: Loading,
	root: string
): Effect.fn.Return<void, LoadRefusal, FileSystem.FileSystem | Path.Path | Digest.Digest> {
	const path = yield* Path.Path
	const fs = yield* FileSystem.FileSystem
	const realRoot = yield* resolveUnderRoot(root, ".")
	const seenDirectories = new Set<string>([realRoot])
	const seenFiles = new Set<string>()

	const isSpecName = (name: string) => refRootExtensions.has(Str.toLowerCase(path.extname(name)))

	type Step = Effect.Effect<void, LoadRefusal, FileSystem.FileSystem | Path.Path | Digest.Digest>

	/**
	 * Walks one directory. A directory is entered once by its real path, so a directory link back
	 * up the tree (a cycle) ends where it closes, and the walk is bounded by the tree itself.
	 */
	const walk = (directory: string): Step => {
		const enter = (real: string): Step => {
			if (seenDirectories.has(real)) {
				return Effect.void
			}

			seenDirectories.add(real)

			return walk(real)
		}

		const settle = (real: string, info: FileSystem.File.Info, specNamed: boolean): Step => {
			if (info.type === "Directory") {
				return enter(real)
			}

			if (!specNamed || !isSpecName(real) || seenFiles.has(real)) {
				return Effect.void
			}

			if (info.type !== "File") {
				return unreadable(real)
			}

			seenFiles.add(real)

			return preloadFile(loading, realRoot, real)
		}

		/**
		 * A name not like a spec file is considered only if it is a directory, found by a `stat`
		 * that never resolves or opens it; anything else under that name is skipped, including a
		 * directory link that leaves the real root (a `node_modules`-style link). A spec-named
		 * escape is still refused.
		 */
		const visitEntry = (name: string): Step => {
			const entry = path.join(directory, name)
			const specNamed = isSpecName(name)
			const considered = specNamed
				? Effect.succeed(true)
				: fs.stat(entry).pipe(
						Effect.map((info) => info.type === "Directory"),
						Effect.orElseSucceed(() => false)
					)

			return considered.pipe(
				Effect.flatMap((consider) =>
					consider
						? resolveUnderRoot(realRoot, path.relative(realRoot, entry)).pipe(
								Effect.matchEffect({
									onFailure: (refusal) =>
										!specNamed && refusal.diagnostic.code === "REF-16/outside-root"
											? Effect.void
											: Effect.fail(refusal),
									onSuccess: (real) =>
										fs.stat(real).pipe(
											Effect.catchTag("PlatformError", () => unreadable(real)),
											Effect.flatMap((info) => settle(real, info, specNamed))
										)
								})
							)
						: Effect.void
				)
			)
		}

		return fs.readDirectory(directory).pipe(
			Effect.catchTag("PlatformError", () => unreadable(directory)),
			Effect.flatMap((names) =>
				Effect.forEach(Arr.sort(names, Order.String), (name) => visitEntry(name), { discard: true })
			)
		)
	}

	yield* walk(realRoot)
})

/**
 * Loads every pair through the loader, in order, then the files under `options.refRoot` (sorted,
 * each keyed by the `file:` URL of its real path), into a set keyed by retrieval URI. All
 * documents, the entry included, share one duplicate check that compares retrieval URIs in normal
 * form. The first refusal ends the load; every refusal is a document-scope diagnostic whose `hint`
 * is the offending pair's path, never the file's content.
 */
export const makeDocumentSet = Effect.fnUntraced(function* makeDocumentSet(
	pairs: readonly DocumentPair[],
	options: DocumentSetOptions
): Effect.fn.Return<DocumentSet, LoadRefusal, FileSystem.FileSystem | Path.Path | Digest.Digest> {
	const fs = yield* FileSystem.FileSystem
	const nowhere: EntryPlace = { kind: "nowhere" }
	const place =
		options.entry.source.kind === "stdin"
			? nowhere
			: yield* fs.realPath(options.entry.source.path).pipe(
					Effect.map((path): EntryPlace => ({ kind: "real", path })),
					Effect.orElseSucceed(() => nowhere)
				)
	const loading: Loading = {
		documents: new Map(),
		entry: { document: options.entry.document, place }
	}

	for (const pair of pairs) {
		yield* loadPair(loading, pair, readOperatorPair)
	}

	if (options.refRoot.kind === "rooted") {
		yield* preloadRoot(loading, options.refRoot.directory)
	}

	return { documents: loading.documents }
})

/** The set of an entry alone: no other document `$ref` may resolve over. */
export const entryAlone: DocumentSet = { documents: new Map() }
